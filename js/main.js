/**
 * js/main.js —— 页面入口
 *
 * 1. 读取 config.json（缺配置时在页面上给出提示，不崩溃）
 * 2. 定时从 Cloudflare D1 读取最新记录，刷新状态灯、经纬度和地图
 * 3. 把新到的记录追加到「原始数据」框（按 id 去重，刷新不重复渲染）
 */

import './theme.js';
import { d1, rawData } from './d1.js';
import { initMapView, updateStatus, updateGps } from './update.js';
import { loadConfig, describeMissing } from './config.js';
import { parseDbTime } from './time.js';

const HELMET = { ONLINE: 1, OFFLINE: 0 };
const RIDE = { DANGER: 0, SAFE: 1, UNKNOWN: 2 };

// 没有数据（或数据过期）时，地图回到这个默认位置
const FALLBACK_POSITION = { longitude: 112.5, latitude: 23.5 };

const config = await loadConfig();

d1.setBase(config.d1.base);
d1.setToken(config.d1.token);

const logEl = document.getElementById('raw-data');
const logStatusEl = document.getElementById('data-status');

// 已经渲染进「原始数据」框的最大记录 id：每次轮询只追加比它新的记录
let lastRenderedId = 0;

showConfigHint(describeMissing(config));
initMapView();
updateStatus(HELMET.OFFLINE, RIDE.UNKNOWN);
updateGps(FALLBACK_POSITION.longitude, FALLBACK_POSITION.latitude, config.map);

function showConfigHint(missing) {
	if (missing.length === 0) return;
	const el = document.getElementById('config-hint');
	if (!el) return;
	el.hidden = false;
	el.textContent =
		`尚未配置：${missing.join('、')}。` +
		'请复制 config.example.json 为 config.json 并填写对应内容，详见 README.md。';
}

function showFallback() {
	updateStatus(HELMET.OFFLINE, RIDE.UNKNOWN);
	updateGps(FALLBACK_POSITION.longitude, FALLBACK_POSITION.latitude, config.map);
}

/** 更新「原始数据」卡片上的读取状态（type：is-ok / is-error，省略为中性） */
function setLogStatus(text, type) {
	if (!logStatusEl) return;
	logStatusEl.textContent = text;
	logStatusEl.className = 'data-status' + (type ? ' ' + type : '');
}

// 时间：年月日时分秒（按本地时区显示）
function formatTime(ms) {
	const d = new Date(ms);
	const pad = (n) => String(n).padStart(2, '0');
	return (
		d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
		' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())
	);
}

/** 追加一条数据库记录到「原始数据」框，超出上限就删掉最早的一条 */
function appendLog(row) {
	if (!logEl) return;

	const line = document.createElement('div');

	const timeEl = document.createElement('span');
	timeEl.className = 'line-time';
	const time = parseDbTime(row.created_at, config.dbTimeZone === 'utc');
	timeEl.textContent =
		'[' + (Number.isFinite(time) ? formatTime(time) : String(row.created_at ?? '--')) + '] ';

	const bodyEl = document.createElement('span');
	const parts = ['#' + row.id];
	if (row.status !== undefined && row.status !== null) parts.push('status=' + row.status);
	if (row.longitude !== undefined && row.longitude !== null) parts.push('longitude=' + row.longitude);
	if (row.latitude !== undefined && row.latitude !== null) parts.push('latitude=' + row.latitude);
	bodyEl.textContent = parts.join('  ');

	line.append(timeEl, bodyEl);
	logEl.appendChild(line);

	const maxLines = config.logLines ?? 100;
	while (logEl.childElementCount > maxLines) {
		logEl.removeChild(logEl.firstElementChild);
	}

	logEl.scrollTop = logEl.scrollHeight; // 自动滚到最新一条
}

async function refresh() {
	// 没配令牌就不用发请求了（页面顶部已经有提示）
	if (!config.d1.token) {
		showFallback();
		setLogStatus('未配置 D1 令牌（config.json → d1.token），无法读取数据。', 'is-error');
		return;
	}

	try {
		// 一次拉取 logLines 条：rows[0] 最新，既喂给状态区也喂给「原始数据」框
		const rows = await rawData.latest(config.logLines);

		// 表里还没有数据
		if (!rows.length) {
			showFallback();
			setLogStatus('数据库里还没有数据。');
			return;
		}

		// 只追加没见过的记录（rows 是 id 倒序，渲染前反转成正序）
		const fresh = rows.filter((row) => row.id > lastRenderedId).reverse();
		if (fresh.length > 0) {
			fresh.forEach(appendLog);
			lastRenderedId = rows[0].id;
		}

		const interval = Math.round(config.pollIntervalMs / 1000);
		setLogStatus(
			fresh.length > 0
				? `已加载 ${logEl?.childElementCount ?? 0} 条记录 · 每 ${interval} 秒刷新`
				: `暂无新数据 · 每 ${interval} 秒刷新`,
			'is-ok',
		);

		// 太久没有新数据 -> 视为离线
		const latest = rows[0];
		const age = Date.now() - parseDbTime(latest.created_at, config.dbTimeZone === 'utc');
		if (!Number.isFinite(age) || age > config.staleAfterMs) {
			showFallback();
			return;
		}

		updateStatus(HELMET.ONLINE, latest.status === 'alive' ? RIDE.SAFE : RIDE.DANGER);
		updateGps(
			latest.longitude ?? FALLBACK_POSITION.longitude,
			latest.latitude ?? FALLBACK_POSITION.latitude,
			config.map,
		);
	} catch (err) {
		// 网络或数据库出错：保持上一次画面，只打印日志，不要让定时器被打断
		console.error('读取最新数据失败：', err);
		setLogStatus(`读取失败：${err.message}`, 'is-error');
	}
}

refresh();

const timer = setInterval(() => {
	if (!document.hidden) refresh(); // 页面在后台时不发请求
}, config.pollIntervalMs);

document.addEventListener('visibilitychange', () => {
	if (!document.hidden) refresh(); // 切回前台立刻刷新一次
});

window.addEventListener('pagehide', () => clearInterval(timer));
