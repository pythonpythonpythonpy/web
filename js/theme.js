/**
 * js/theme.js —— 界面风格切换（科幻 / 政务 / 简约）
 *
 * 首屏由 index.html 里的内联脚本提前写入 data-theme，避免样式闪烁；
 * 这里只负责按钮交互、aria 状态、浏览器主题色，以及把选择记到 localStorage。
 */

const STORAGE_KEY = 'helmet-theme';
const THEMES = ['scifi', 'gov', 'lite'];
const THEME_COLORS = {
	scifi: '#04070f',
	gov: '#f3efe6',
	lite: '#eef3fa',
};

const buttons = document.querySelectorAll('[data-theme-choice]');
const themeColor = document.querySelector('meta[name="theme-color"]');

function applyTheme(theme, persist) {
	const next = THEMES.includes(theme) ? theme : 'scifi';
	document.documentElement.dataset.theme = next;

	for (const btn of buttons) {
		btn.setAttribute('aria-pressed', String(btn.dataset.themeChoice === next));
	}

	if (themeColor) themeColor.setAttribute('content', THEME_COLORS[next]);

	if (persist) {
		try {
			localStorage.setItem(STORAGE_KEY, next);
		} catch {
			// 隐私模式 / 禁用存储时忽略，主题在本次会话内仍然有效
		}
	}
}

for (const btn of buttons) {
	btn.addEventListener('click', () => applyTheme(btn.dataset.themeChoice, true));
}

// 多个标签页同时打开时保持风格一致
window.addEventListener('storage', (event) => {
	if (event.key === STORAGE_KEY && THEMES.includes(event.newValue)) {
		applyTheme(event.newValue, false);
	}
});

applyTheme(document.documentElement.dataset.theme, false);
