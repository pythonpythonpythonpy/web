import { rawData } from './d1.js';
import { Status_Update } from './updata.js';
import { GPS_Update } from './updata.js';

const rawDataEl = document.getElementById('raw-data');
const statusEl = document.getElementById('data-status');
const refreshBtn = document.getElementById('data-refresh');

const MAX_ROWS = 50;               // 「原始数据」框最多显示多少条
const STALE_MS = 30 * 60 * 1000;   // 最新一条超过 30 分钟没更新就当离线

function formatTime(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
        ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
}

let lastRender = '';

function renderRows(rows) {
    const parts = rows.map((row) => {
        const line = document.createElement('div');

        const timeEl = document.createElement('span');
        timeEl.className = 'line-time';
        timeEl.textContent = '[' + (row.created_at ? formatTime(new Date(row.created_at)) : '无时间') + '] ';

        const bodyEl = document.createElement('span');
        bodyEl.textContent = 'status: ' + (row.status ?? '') +
            ', longitude: ' + (row.longitude ?? '') +
            ', latitude: ' + (row.latitude ?? '');

        line.append(timeEl, bodyEl);
        return line;
    });

    const html = parts.map((p) => p.innerHTML).join('');
    if (html === lastRender) return; // 内容没变就不动 DOM，避免滚动位置被重置
    lastRender = html;
    rawDataEl.replaceChildren(...parts);
    rawDataEl.scrollTop = rawDataEl.scrollHeight;
}

async function main() {
    try {
        const rows = await rawData.latest(MAX_ROWS);
        if (!rows.length) {
            statusEl.className = 'data-status';
            statusEl.textContent = '数据库暂无数据';
            return;
        }

        const row = rows[0];
        const now = new Date().getTime();
        const time_row = new Date(row.created_at).getTime();
        if (now - time_row > STALE_MS) {
            Status_Update(0, 2);
            GPS_Update(112.5, 23.5);
        } else if (row.status === 'alive') {
            Status_Update(1, 1);
        } else {
            Status_Update(1, 0);
        }
        GPS_Update(row.longitude, row.latitude);

        renderRows(rows);
        statusEl.className = 'data-status';
        statusEl.textContent = '最近更新：' + formatTime(new Date(row.created_at));
    } catch (err) {
        statusEl.className = 'data-status error';
        statusEl.textContent = '读取 D1 失败：' + (err && err.message ? err.message : err);
    }
}

refreshBtn.addEventListener('click', main);
main();
const timer = setInterval(main, 5 * 1000);