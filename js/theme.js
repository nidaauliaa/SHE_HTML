const THEME_KEY = 'she_theme';
const savedTheme = SHEStorage.getItem(THEME_KEY);
document.documentElement.dataset.theme = savedTheme === 'dark' ? 'dark' : 'light';

function themeToggleButton() {
    const dark = document.documentElement.dataset.theme === 'dark';
    return `<button type="button" class="theme-toggle" onclick="toggleTheme()" aria-label="Ganti ke mode ${dark ? 'terang' : 'gelap'}" title="Ganti ke mode ${dark ? 'terang' : 'gelap'}">${themeToggleIcon(dark)}</button>`;
}

function themeToggleIcon(dark) {
    return dark
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.1A8.5 8.5 0 0 1 8.9 3.8 8.5 8.5 0 1 0 20.2 15.1Z"/></svg>';
}

function toggleTheme() {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    SHEStorage.setItem(THEME_KEY, theme);
    document.querySelectorAll('.theme-toggle').forEach(button => {
        const dark = theme === 'dark';
        button.innerHTML = themeToggleIcon(dark);
        button.setAttribute('aria-label', `Ganti ke mode ${dark ? 'terang' : 'gelap'}`);
        button.setAttribute('title', `Ganti ke mode ${dark ? 'terang' : 'gelap'}`);
    });
}

document.addEventListener('DOMContentLoaded', () => {
    if (document.querySelector('.theme-toggle')) return;
    const aparHeader = document.querySelector('.apar-header > div:last-child');
    if (aparHeader) {
        aparHeader.insertAdjacentHTML('afterbegin', themeToggleButton());
        return;
    }
    document.body.insertAdjacentHTML('beforeend', `<div class="theme-floating">${themeToggleButton()}</div>`);
});
