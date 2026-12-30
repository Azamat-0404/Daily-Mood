/* =========================================================
   DAILY MOOD — Vanilla JS SPA (без авторизации)
   ========================================================= */

const state = {
    settings: null,
    currentView: 'home',
    calendarMonth: new Date(),
    selectedCalendarDay: null,
    statsRange: 7,
};

const MOODS = [
    { key: 'отлично', emoji: '✨', label: 'Отлично', color: '#C7B3E5', score: 5 },
    { key: 'хорошо', emoji: '🌸', label: 'Хорошо', color: '#F5D5D9', score: 4 },
    { key: 'нормально', emoji: '☁️', label: 'Нормально', color: '#D5DCE8', score: 3 },
    { key: 'грустно', emoji: '🌧️', label: 'Грустно', color: '#A8B5D9', score: 2 },
    { key: 'тяжёлый день', emoji: '🖤', label: 'Тяжёлый', color: '#8E8A96', score: 1 },
];

const QUOTES = [
    "Ты делаешь лучше, чем тебе кажется.",
    "Сегодня можно просто быть.",
    "Маленькие шаги — тоже путь.",
    "Твои чувства имеют значение.",
    "Не спеши. Всё успеется.",
    "Дыши. Ты в порядке.",
    "Забота о себе — не эгоизм.",
    "Улыбка тоже считается победой.",
    "Ты справишься. По-своему.",
    "Сегодня хороший день, чтобы быть собой.",
];

const NAV = [
    { id: 'home', icon: 'home', label: 'Сегодня', hash: '#/' },
    { id: 'notebook', icon: 'book-open', label: 'Блокнот', hash: '#/notebook' },
    { id: 'share', icon: 'send', label: 'Поделиться', hash: '#/share' },
    { id: 'calendar', icon: 'calendar-days', label: 'Календарь', hash: '#/calendar' },
    { id: 'stats', icon: 'bar-chart-3', label: 'Статистика', hash: '#/stats' },
    { id: 'settings', icon: 'settings', label: 'Ещё', hash: '#/settings' },
];

const DEFAULT_SETTINGS = {
    name: '',
    theme: 'light',
    telegram_enabled: true,
    notifications_enabled: true,
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ========== UTILS ========== */
function esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function pad(n) { return String(n).padStart(2, '0'); }
function dayKey(d) {
    const x = new Date(d);
    return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}
function todayKey() { return dayKey(new Date()); }
function fmtDate(iso, withTime = false) {
    const d = new Date(iso);
    const date = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    if (!withTime) return date;
    return `${date}, ${d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
}
function moodInfo(key) { return MOODS.find(m => m.key === key) || MOODS[2]; }
function quoteOfDay() {
    const day = Math.floor(Date.now() / 86400000);
    return QUOTES[Math.abs(day) % QUOTES.length];
}
function haptic(ms = 10) { if ('vibrate' in navigator) { try { navigator.vibrate(ms); } catch {} } }
function refreshIcons() { if (window.lucide) window.lucide.createIcons({ nameAttr: 'data-lucide' }); }

/* ========== API ========== */
async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    const res = await fetch(path, { ...opts, headers });
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || `Ошибка ${res.status}`);
    }
    return res.json();
}

/* ========== TOAST ========== */
function toast(text, kind = 'ok') {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    const icons = { ok: 'check-circle-2', err: 'alert-circle', info: 'info' };
    el.innerHTML = `<i data-lucide="${icons[kind] || 'info'}" style="width:16px;height:16px"></i><span>${esc(text)}</span>`;
    $('#toast-container').appendChild(el);
    refreshIcons();
    setTimeout(() => {
        el.style.transition = 'opacity 0.25s'; el.style.opacity = '0';
        setTimeout(() => el.remove(), 250);
    }, 2800);
}

/* ========== MODAL ========== */
function openModal({ title, content, onConfirm, confirmText = 'Готово', cancelText = 'Отмена', danger = false }) {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
        <div class="modal">
            <h3>${esc(title)}</h3>
            <div class="modal-content">${content}</div>
            <div class="modal-actions">
                <button class="btn btn-ghost" data-act="cancel">${esc(cancelText)}</button>
                <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="confirm">${esc(confirmText)}</button>
            </div>
        </div>`;
    $('#modal-root').appendChild(wrap);
    const close = () => { wrap.style.opacity = '0'; setTimeout(() => wrap.remove(), 200); };
    wrap.addEventListener('click', e => {
        if (e.target === wrap) close();
        if (e.target.closest('[data-act="cancel"]')) close();
        if (e.target.closest('[data-act="confirm"]') && onConfirm) onConfirm(close);
    });
    refreshIcons();
    return close;
}

/* ========== EMPTY STATE ========== */
function renderEmpty(emoji, title, subtitle, actionHtml = '') {
    return `<div class="empty-state card"><div class="empty-emoji">${emoji}</div>
        <div class="empty-title">${esc(title)}</div>
        ${subtitle ? `<div class="empty-subtitle">${esc(subtitle)}</div>` : ''}
        ${actionHtml}</div>`;
}

/* ========== ROUTER ========== */
window.addEventListener('hashchange', render);

function render() {
    const hash = location.hash || '#/';
    const viewName = hash.replace(/^#\//, '').split('/')[0] || 'home';
    state.currentView = viewName;
    renderMainApp();
}

/* ========== SETTINGS LOAD ========== */
async function loadSettings() {
    try {
        state.settings = await api('/api/settings');
        applyTheme(state.settings.theme || 'light');
        return state.settings;
    } catch (e) {
        console.error(e);
        state.settings = { ...DEFAULT_SETTINGS };
        applyTheme(state.settings.theme);
        return state.settings;
    }
}
function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'dark' ? '#17141E' : '#FBF8F3';
}

/* ========== MAIN APP ========== */
async function renderMainApp() {
    if (!state.settings) await loadSettings();
    $('#app').classList.add('with-nav');
    const view = state.currentView;
    $('#app').innerHTML = `
        <div class="screen" id="main-screen"></div>
        <nav class="bottom-nav">
            <div class="bottom-nav-inner">
                ${NAV.map(n => `
                    <a href="${n.hash}" class="nav-item ${n.id === view ? 'active' : ''}">
                        <div class="nav-icon-wrap"><i data-lucide="${n.icon}" style="width:18px;height:18px"></i></div>
                        <span class="nav-label">${n.label}</span>
                    </a>`).join('')}
            </div>
        </nav>`;
    refreshIcons();
    const target = $('#main-screen');
    const map = {
        home: renderHome, notebook: renderNotebook, share: renderShare,
        calendar: renderCalendar, stats: renderStats, settings: renderSettings,
    };
    (map[view] || renderHome)(target);
    refreshIcons();
}

/* ========== HOME ========== */
async function renderHome(root) {
    const user = state.settings;
    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
    const dateStr = new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' });

    const allMoods = await api('/api/moods').catch(() => []);
    const todayMood = allMoods.find(m => dayKey(m.created_at) === todayKey());

    let streak = 0;
    const daySet = new Set(allMoods.map(m => dayKey(m.created_at)));
    for (let i = 0; i < 60; i++) {
        const d = new Date(); d.setDate(d.getDate() - i);
        if (daySet.has(dayKey(d))) streak++;
        else if (i > 0) break;
    }

    const recent = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date(); d.setDate(d.getDate() - i);
        const k = dayKey(d);
        const m = allMoods.find(x => dayKey(x.created_at) === k);
        recent.push({
            label: d.toLocaleDateString('ru-RU', { weekday: 'short' }).slice(0, 2),
            mood: m ? m.mood : null,
        });
    }

    root.innerHTML = `
        <div class="page-header">
            <div>
                <div class="greeting">${greeting}${user.name ? ', ' + esc(user.name) : ''} 💜</div>
                <h1>${dateStr}</h1>
            </div>
            ${streak > 0 ? `
                <div class="streak-ring" title="Дней подряд">
                    <svg width="52" height="52">
                        <circle class="bg" cx="26" cy="26" r="22" fill="none" stroke-width="4"/>
                        <circle class="fg" cx="26" cy="26" r="22" fill="none" stroke-width="4"
                            stroke-linecap="round"
                            stroke-dasharray="${2 * Math.PI * 22}"
                            stroke-dashoffset="${2 * Math.PI * 22 * (1 - Math.min(streak, 7) / 7)}"/>
                    </svg>
                    <div class="streak-number">${streak}</div>
                </div>` : ''}
        </div>

        <div class="card-elevated mb-4" id="mood-card">
            ${todayMood ? renderTodayMood(todayMood) : renderMoodPicker()}
        </div>

        ${recent.some(r => r.mood) ? `
        <div class="card mb-4">
            <div class="text-xs text-muted mb-3" style="font-weight:600;text-transform:uppercase;letter-spacing:0.04em">Последние 7 дней</div>
            <div class="week-preview">
                ${recent.map(r => `
                    <div class="week-day">
                        <div class="week-day-circle ${r.mood ? 'filled' : ''}"
                             style="${r.mood ? `background:${moodInfo(r.mood).color}50` : ''}">
                            ${r.mood ? moodInfo(r.mood).emoji : '·'}
                        </div>
                        <div class="week-day-label">${r.label}</div>
                    </div>`).join('')}
            </div>
        </div>` : ''}

        <div class="card-elevated quote-card mb-4">
            <div class="flex gap-3 items-center">
                <div class="quote-icon"><i data-lucide="sparkles" style="width:16px;height:16px"></i></div>
                <div>
                    <div class="text-xs text-muted" style="font-weight:600;text-transform:uppercase;letter-spacing:0.04em">Фраза дня</div>
                    <p style="font-weight:500;margin-top:2px">${esc(quoteOfDay())}</p>
                </div>
            </div>
        </div>

        <a href="#/notebook" class="card card-clickable flex items-center justify-between mb-4" style="text-decoration:none">
            <div class="flex items-center gap-3">
                <div style="width:40px;height:40px;border-radius:14px;background:var(--lavender-soft);display:flex;align-items:center;justify-content:center;color:var(--lavender-dark)">
                    <i data-lucide="book-open" style="width:18px;height:18px"></i>
                </div>
                <div>
                    <div style="font-weight:600;font-size:14px">Личный блокнот</div>
                    <div class="text-xs text-muted">Только для тебя</div>
                </div>
            </div>
            <i data-lucide="chevron-right" style="width:18px;height:18px;color:var(--text-muted)"></i>
        </a>`;
    refreshIcons();

    if (todayMood) bindTodayMood(root, todayMood);
    else bindMoodPicker(root);
}

function renderMoodPicker() {
    return `
        <h2 style="margin-bottom:16px">Как ты сегодня?</h2>
        <div class="mood-picker" id="mood-picker">
            ${MOODS.map(m => `
                <button class="mood-btn" data-mood="${esc(m.key)}">
                    <span class="mood-emoji">${m.emoji}</span>
                    <span class="mood-label">${m.label}</span>
                </button>`).join('')}
        </div>
        <div id="mood-form" style="display:none">
            <div class="field">
                <label class="label">Заметка (необязательно)</label>
                <textarea class="textarea" id="mood-note" rows="3" maxlength="500"
                    placeholder="Несколько слов о сегодняшнем дне..."></textarea>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                <button class="btn btn-ghost" id="save-personal">Сохранить лично</button>
                <button class="btn btn-primary" id="save-share">Поделиться</button>
            </div>
        </div>`;
}

function renderTodayMood(mood) {
    const info = moodInfo(mood.mood);
    return `
        <div class="flex items-center justify-between mb-3">
            <h2 style="font-size:15px">Сегодня ты чувствуешь</h2>
            <button class="btn-icon" id="edit-mood" title="Изменить">
                <i data-lucide="pencil" style="width:15px;height:15px"></i>
            </button>
        </div>
        <div class="mood-result" style="background:${info.color}40">
            <div class="mood-result-emoji">${info.emoji}</div>
            <div class="mood-result-info">
                <div class="mood-name">${esc(info.label)}</div>
                ${mood.note ? `<div class="mood-note">${esc(mood.note)}</div>` : ''}
                ${mood.shared ? `<span class="chip chip-lavender" style="margin-top:4px">отправлено</span>` : ''}
            </div>
        </div>
        <div class="text-xs text-muted">Ты можешь изменить запись в любой момент</div>`;
}

function bindMoodPicker(root, prefill = null) {
    let selected = prefill?.mood || null;
    const picker = $('#mood-picker', root);
    const form = $('#mood-form', root);

    const applySelection = key => {
        $$('.mood-btn', picker).forEach(b => {
            const on = b.dataset.mood === key;
            const m = moodInfo(b.dataset.mood);
            b.classList.toggle('selected', on);
            b.style.background = on ? m.color + '50' : '';
            b.style.boxShadow = on ? `0 0 0 2px ${m.color}` : '';
        });
        if (key) form.style.display = 'block';
    };

    $$('.mood-btn', picker).forEach(btn => {
        btn.addEventListener('click', () => {
            selected = btn.dataset.mood;
            haptic(10);
            applySelection(selected);
        });
    });

    if (prefill) applySelection(prefill.mood);
    if (prefill?.note) $('#mood-note', form).value = prefill.note;

    const saveBtn = $('#save-personal', form);
    const shareBtn = $('#save-share', form);
    const isEdit = !!prefill?.id;

    saveBtn.textContent = isEdit ? 'Обновить' : 'Сохранить лично';
    shareBtn.textContent = isEdit ? 'Обновить и поделиться' : 'Поделиться';

    saveBtn.addEventListener('click', () => submitMood(selected, false, prefill?.id));
    shareBtn.addEventListener('click', () => {
        openModal({
            title: isEdit ? 'Обновить и поделиться?' : 'Поделиться настроением?',
            content: `<p class="text-sm text-muted">Это сообщение уйдёт только по твоему желанию. Ничего личного не отправляется автоматически.</p>`,
            confirmText: 'Отправить',
            onConfirm: close => { close(); submitMood(selected, true, prefill?.id); },
        });
    });
}

async function submitMood(mood, shared, existingId = null) {
    if (!mood) return;
    const note = $('#mood-note')?.value.trim() || '';
    try {
        if (existingId) {
            await api(`/api/moods/${existingId}`, {
                method: 'PUT', body: JSON.stringify({ mood, note, shared }),
            });
        } else {
            await api('/api/moods', {
                method: 'POST', body: JSON.stringify({ mood, note, shared }),
            });
        }
        haptic(20);
        toast(shared ? 'Отправлено 💌' : 'Сохранено 💜');
        await renderHome($('#main-screen'));
        refreshIcons();
    } catch (e) {
        toast(e.message, 'err');
        haptic([10, 40, 10]);
    }
}

function bindTodayMood(root, mood) {
    $('#edit-mood', root).addEventListener('click', () => {
        const card = $('#mood-card', root);
        card.innerHTML = renderMoodPicker();
        refreshIcons();
        bindMoodPicker(card, mood);
    });
}

/* ========== NOTEBOOK ========== */
async function renderNotebook(root) {
    const entries = await api('/api/notebook').catch(() => []);

    root.innerHTML = `
        <div class="page-header">
            <div>
                <h1>Блокнот</h1>
                <div class="greeting">Только для тебя</div>
            </div>
        </div>

        <div class="search-wrap">
            <i data-lucide="search" class="search-icon" style="width:18px;height:18px"></i>
            <input class="input search-input" id="nb-search" placeholder="Поиск по записям..." />
            <button class="search-clear hidden" id="nb-clear">
                <i data-lucide="x" style="width:14px;height:14px"></i>
            </button>
        </div>

        <div id="nb-list"></div>

        <button class="fab" id="nb-add" title="Новая запись">
            <i data-lucide="plus" style="width:24px;height:24px"></i>
        </button>`;
    refreshIcons();

    const search = $('#nb-search', root);
    const clear = $('#nb-clear', root);
    const list = $('#nb-list', root);

    const highlight = (text, q) => {
        if (!q) return esc(text);
        const qt = q.trim();
        if (!qt) return esc(text);
        const re = new RegExp(`(${qt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
        return text.split(re).map(part =>
            part.toLowerCase() === qt.toLowerCase() ? `<mark>${esc(part)}</mark>` : esc(part)
        ).join('');
    };

    const renderList = () => {
        const q = search.value.trim();
        const filtered = q
            ? entries.filter(e =>
                e.title.toLowerCase().includes(q.toLowerCase()) ||
                e.content.toLowerCase().includes(q.toLowerCase()))
            : entries;

        if (filtered.length === 0) {
            list.innerHTML = entries.length === 0
                ? renderEmpty('📖', 'Пока пусто', 'Создай первую запись — здесь можно писать всё, что на душе',
                    `<button class="btn btn-primary" id="empty-add"><i data-lucide="plus" style="width:16px;height:16px"></i> Создать запись</button>`)
                : renderEmpty('🔍', 'Ничего не найдено', 'Попробуй другой запрос');
            refreshIcons();
            $('#empty-add', list)?.addEventListener('click', openNewEntry);
            return;
        }

        list.innerHTML = `<div class="stagger">${filtered.map(e => `
            <div class="list-item" data-id="${e.id}">
                <div class="item-content">
                    <div class="item-date">${fmtDate(e.created_at, true)}${e.updated_at !== e.created_at ? ' · изм.' : ''}</div>
                    ${e.title ? `<div class="item-title">${highlight(e.title, q)}</div>` : ''}
                    <div class="item-text">${highlight(e.content, q)}</div>
                </div>
                <div class="item-actions">
                    <button class="btn-icon" data-act="edit" title="Редактировать">
                        <i data-lucide="pencil" style="width:15px;height:15px"></i>
                    </button>
                    <button class="btn-icon" data-act="delete" title="Удалить">
                        <i data-lucide="trash-2" style="width:15px;height:15px"></i>
                    </button>
                </div>
            </div>`).join('')}</div>`;
        refreshIcons();

        $$('.list-item', list).forEach(item => {
            const id = Number(item.dataset.id);
            const entry = entries.find(e => e.id === id);
            item.querySelector('[data-act="edit"]')?.addEventListener('click', () => openEditEntry(entry));
            item.querySelector('[data-act="delete"]')?.addEventListener('click', () => deleteEntry(entry));
        });
    };

    const openNewEntry = () => {
        openEntryModal(null, async () => { await renderNotebook(root); });
    };

    const openEditEntry = entry => {
        openEntryModal(entry, async () => { await renderNotebook(root); });
    };

    const deleteEntry = entry => {
        openModal({
            title: 'Удалить запись?',
            content: `<p class="text-sm text-muted">Это действие нельзя отменить.</p>`,
            confirmText: 'Удалить', danger: true,
            onConfirm: async close => {
                try {
                    await api(`/api/notebook/${entry.id}`, { method: 'DELETE' });
                    close();
                    toast('Удалено');
                    haptic(10);
                    entries.splice(entries.indexOf(entry), 1);
                    renderList();
                } catch (e) { toast(e.message, 'err'); }
            },
        });
    };

    $('#nb-add', root).addEventListener('click', openNewEntry);
    search.addEventListener('input', () => {
        clear.classList.toggle('hidden', !search.value);
        renderList();
    });
    clear.addEventListener('click', () => {
        search.value = ''; clear.classList.add('hidden'); renderList();
    });

    renderList();
}

function openEntryModal(entry, onDone) {
    const isEdit = !!entry;
    const draftKey = 'dm_notebook_draft';
    let draft = { title: '', content: '' };
    if (!isEdit) {
        try { draft = JSON.parse(localStorage.getItem(draftKey) || 'null') || draft; } catch {}
    }
    const initial = isEdit ? { title: entry.title, content: entry.content } : draft;

    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
        <div class="modal">
            <h3>${isEdit ? 'Редактировать' : 'Новая запись'}</h3>
            <div class="field">
                <label class="label">Заголовок</label>
                <input class="input" id="nb-title" maxlength="100" placeholder="Необязательно" value="${esc(initial.title)}">
            </div>
            <div class="field">
                <label class="label">Текст</label>
                <textarea class="textarea" id="nb-content" rows="7" maxlength="5000"
                    placeholder="Пиши всё, что хочется...">${esc(initial.content)}</textarea>
            </div>
            <div class="modal-actions">
                <button class="btn btn-ghost" data-act="cancel">Отмена</button>
                <button class="btn btn-primary" data-act="save">Сохранить</button>
            </div>
        </div>`;
    $('#modal-root').appendChild(wrap);
    refreshIcons();

    const titleEl = $('#nb-title', wrap);
    const contentEl = $('#nb-content', wrap);
    const close = () => { wrap.style.opacity = '0'; setTimeout(() => wrap.remove(), 200); };

    if (!isEdit) {
        const saveDraft = () => localStorage.setItem(draftKey, JSON.stringify({
            title: titleEl.value, content: contentEl.value,
        }));
        titleEl.addEventListener('input', saveDraft);
        contentEl.addEventListener('input', saveDraft);
    }

    wrap.addEventListener('click', e => {
        if (e.target === wrap) close();
        if (e.target.closest('[data-act="cancel"]')) close();
        if (e.target.closest('[data-act="save"]')) {
            const title = titleEl.value.trim();
            const content = contentEl.value.trim();
            if (!content) { toast('Напиши что-нибудь', 'err'); return; }
            (async () => {
                try {
                    if (isEdit) {
                        await api(`/api/notebook/${entry.id}`, {
                            method: 'PUT', body: JSON.stringify({ title, content }),
                        });
                    } else {
                        await api('/api/notebook', {
                            method: 'POST', body: JSON.stringify({ title, content }),
                        });
                        localStorage.removeItem(draftKey);
                    }
                    close();
                    toast('Сохранено');
                    haptic(20);
                    onDone?.();
                } catch (e) { toast(e.message, 'err'); }
            })();
        }
    });
}

/* ========== SHARE ========== */
async function renderShare(root) {
    const history = await api('/api/shared').catch(() => []);
    const templates = ['Привет 💜 Думаю о тебе', 'Хорошего дня ☀️', 'Скучаю 🌸', 'Спасибо, что ты рядом', 'Обнимаю 🤍'];
    const tgOff = state.settings?.telegram_enabled === false;

    root.innerHTML = `
        <div class="page-header">
            <div>
                <h1>Поделиться</h1>
                <div class="greeting">Только то, что ты выберешь сама</div>
            </div>
        </div>

        ${tgOff ? `
            <div class="card mb-4" style="background:var(--pink-soft);border-color:var(--pink)">
                Telegram отвязан в настройках — отправка недоступна.
            </div>` : ''}

        <div class="card-elevated mb-4">
            <div class="flex items-center gap-2 text-xs text-muted mb-3" style="font-weight:600;text-transform:uppercase;letter-spacing:0.04em">
                <i data-lucide="sparkles" style="width:14px;height:14px"></i> Быстрые шаблоны
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px">
                ${templates.map(t => `<button class="chip chip-muted template-btn" data-text="${esc(t)}">${esc(t)}</button>`).join('')}
            </div>
            <div class="field">
                <label class="label">Сообщение</label>
                <textarea class="textarea" id="share-text" rows="5" maxlength="2000"
                    placeholder="Напиши что-нибудь приятное или просто расскажи о дне..."></textarea>
            </div>
            <button class="btn btn-primary btn-full" id="share-send" ${tgOff ? 'disabled' : ''}>
                <i data-lucide="send" style="width:16px;height:16px"></i> Отправить
            </button>
        </div>

        <div class="mb-3" style="display:flex;align-items:center;gap:8px">
            <i data-lucide="history" style="width:16px;height:16px;color:var(--text-muted)"></i>
            <div class="text-sm text-muted" style="font-weight:600">История</div>
        </div>

        ${history.length === 0
            ? renderEmpty('💌', 'Пока ничего не отправлялось', 'Здесь появится история того, чем ты поделилась')
            : `<div class="stagger">${history.map(h => `
                <div class="list-item">
                    <div class="item-content">
                        <div class="item-date">${fmtDate(h.created_at, true)} · ${esc(h.type)}</div>
                        <div class="item-text">${esc(h.content)}</div>
                    </div>
                </div>`).join('')}</div>`}`;
    refreshIcons();

    const textEl = $('#share-text', root);
    $$('.template-btn', root).forEach(b => b.addEventListener('click', () => {
        textEl.value = b.dataset.text;
        haptic(10);
        textEl.focus();
    }));

    $('#share-send', root)?.addEventListener('click', () => {
        const text = textEl.value.trim();
        if (!text) return;
        openModal({
            title: 'Отправить сообщение?',
            content: `<p class="text-sm text-muted mb-3">Оно уйдёт только этому человеку. Уверена?</p>
                <div style="background:var(--muted);border-radius:12px;padding:12px;font-size:13px;word-break:break-word">${esc(text)}</div>`,
            confirmText: 'Отправить',
            onConfirm: async close => {
                close();
                try {
                    await api('/api/shared', {
                        method: 'POST',
                        body: JSON.stringify({ type: 'message', content: text }),
                    });
                    haptic(20);
                    toast('Отправлено 💌');
                    await renderShare(root);
                } catch (e) {
                    toast(e.message, 'err');
                    haptic([10, 40, 10]);
                }
            },
        });
    });
}

/* ========== CALENDAR ========== */
async function renderCalendar(root) {
    const cursor = state.calendarMonth;
    const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);

    const fromIso = monthStart.toISOString();
    const toIso = new Date(monthEnd.getTime() + 86400000).toISOString();

    const moods = await api(`/api/moods?from_=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`).catch(() => []);
    const byDay = {};
    moods.forEach(m => {
        const k = dayKey(m.created_at);
        if (!byDay[k]) byDay[k] = [];
        byDay[k].push(m);
    });

    const monthName = cursor.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
    const firstWeekday = (monthStart.getDay() + 6) % 7;
    const totalDays = monthEnd.getDate();
    const cells = [];

    const prevMonthEnd = new Date(cursor.getFullYear(), cursor.getMonth(), 0);
    for (let i = firstWeekday - 1; i >= 0; i--) {
        const d = new Date(prevMonthEnd);
        d.setDate(prevMonthEnd.getDate() - i);
        cells.push({ date: d, out: true });
    }
    for (let i = 1; i <= totalDays; i++) {
        cells.push({ date: new Date(cursor.getFullYear(), cursor.getMonth(), i), out: false });
    }
    while (cells.length % 7 !== 0) {
        const last = cells[cells.length - 1].date;
        const d = new Date(last); d.setDate(d.getDate() + 1);
        cells.push({ date: d, out: true });
    }

    const selKey = state.selectedCalendarDay ? dayKey(state.selectedCalendarDay) : null;
    const selMoods = selKey ? (byDay[selKey] || []) : [];
    const selLabel = state.selectedCalendarDay
        ? state.selectedCalendarDay.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' })
        : null;

    root.innerHTML = `
        <div class="page-header"><div><h1>Календарь</h1></div></div>

        <div class="card-elevated mb-4">
            <div class="calendar-header">
                <button class="cal-nav-btn" id="cal-prev"><i data-lucide="chevron-left" style="width:20px;height:20px"></i></button>
                <h2>${monthName}</h2>
                <button class="cal-nav-btn" id="cal-next"><i data-lucide="chevron-right" style="width:20px;height:20px"></i></button>
            </div>

            <div class="calendar-weekdays">
                ${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d => `<div class="calendar-weekday">${d}</div>`).join('')}
            </div>

            <div class="calendar-grid">
                ${cells.map(c => {
                    const k = dayKey(c.date);
                    const dayMoods = byDay[k] || [];
                    const first = dayMoods[0];
                    const isToday = k === todayKey();
                    const isSel = selKey === k;
                    const info = first ? moodInfo(first.mood) : null;
                    return `<button class="cal-day ${c.out ? 'out-month' : ''} ${isToday ? 'today' : ''} ${isSel ? 'selected' : ''}"
                                data-key="${k}" data-ts="${c.date.toISOString()}"
                                style="${info ? `background:${info.color}55` : ''}">
                        <span>${c.date.getDate()}</span>
                        ${info ? `<span class="cal-emoji">${info.emoji}</span>` : ''}
                        ${first?.shared ? `<span class="shared-dot"></span>` : ''}
                    </button>`;
                }).join('')}
            </div>

            <div class="calendar-legend">
                <div class="legend-item"><span class="legend-dot" style="background:var(--lavender)"></span> отправлено</div>
                <div class="legend-item"><span class="legend-dot" style="background:${moodInfo('хорошо').color}"></span> настроение</div>
            </div>
        </div>

        ${selLabel ? `
        <div class="card-elevated mb-4">
            <h2 style="font-size:15px;margin-bottom:12px">${esc(selLabel)}</h2>
            ${selMoods.length === 0
                ? `<div class="text-sm text-muted">Записей настроения за этот день нет.</div>`
                : selMoods.map(m => {
                    const info = moodInfo(m.mood);
                    return `<div class="mood-result" style="background:${info.color}40;margin-bottom:8px">
                        <div class="mood-result-emoji">${info.emoji}</div>
                        <div class="mood-result-info">
                            <div class="mood-name">${esc(info.label)}</div>
                            ${m.note ? `<div class="mood-note">${esc(m.note)}</div>` : ''}
                        </div>
                    </div>`;
                }).join('')}
        </div>` : ''}`;
    refreshIcons();

    $('#cal-prev', root)?.addEventListener('click', () => {
        state.calendarMonth = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1);
        renderCalendar(root);
    });
    $('#cal-next', root)?.addEventListener('click', () => {
        state.calendarMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
        renderCalendar(root);
    });
    $$('.cal-day', root).forEach(btn => {
        btn.addEventListener('click', () => {
            state.selectedCalendarDay = new Date(btn.dataset.ts);
            renderCalendar(root);
        });
    });
}

/* ========== STATS ========== */
async function renderStats(root) {
    const range = state.statsRange || 7;
    const allMoods = await api('/api/moods').catch(() => []);
    const since = new Date();
    since.setDate(since.getDate() - (range - 1));
    since.setHours(0, 0, 0, 0);

    const filtered = allMoods.filter(m => new Date(m.created_at) >= since);
    const counts = {};
    MOODS.forEach(m => { counts[m.key] = 0; });
    filtered.forEach(m => {
        if (counts[m.mood] !== undefined) counts[m.mood]++;
    });

    const total = filtered.length;
    const avgScore = total
        ? (filtered.reduce((acc, m) => acc + moodInfo(m.mood).score, 0) / total).toFixed(1)
        : '—';

    root.innerHTML = `
        <div class="page-header"><div><h1>Статистика</h1></div></div>

        <div class="flex gap-2 mb-4">
            ${[7, 14, 30].map(d => `
                <button class="chip ${range === d ? 'chip-lavender' : 'chip-muted'} stats-range-btn" data-days="${d}">
                    ${d} дней
                </button>`).join('')}
        </div>

        <div class="card-elevated mb-4">
            <div class="text-xs text-muted" style="font-weight:600;text-transform:uppercase;letter-spacing:0.04em">Средний балл</div>
            <div style="font-size:28px;font-weight:700;margin-top:4px">${avgScore} <span class="text-xs text-muted">/ 5</span></div>
            <div class="text-xs text-muted mt-1">Записей за период: ${total}</div>
        </div>

        <div class="card-elevated">
            <h2 style="font-size:15px;margin-bottom:14px">Распределение настроений</h2>
            ${total === 0
                ? renderEmpty('📊', 'Нет данных за этот период', 'Отметь настроение на вкладке «Сегодня»')
                : MOODS.map(m => {
                    const c = counts[m.key] || 0;
                    const pct = total ? Math.round((c / total) * 100) : 0;
                    return `<div style="margin-bottom:12px">
                        <div class="flex justify-between text-xs mb-1">
                            <span>${m.emoji} ${esc(m.label)}</span>
                            <span class="text-muted">${c} (${pct}%)</span>
                        </div>
                        <div style="height:8px;border-radius:999px;background:var(--muted);overflow:hidden">
                            <div style="height:100%;width:${pct}%;background:${m.color};border-radius:999px"></div>
                        </div>
                    </div>`;
                }).join('')}
        </div>`;
    refreshIcons();

    $$('.stats-range-btn', root).forEach(btn => {
        btn.addEventListener('click', () => {
            state.statsRange = Number(btn.dataset.days);
            renderStats(root);
        });
    });
}

/* ========== SETTINGS ========== */
async function renderSettings(root) {
    const s = state.settings || DEFAULT_SETTINGS;

    root.innerHTML = `
        <div class="page-header"><div><h1>Настройки</h1></div></div>

        <div class="card-elevated mb-4">
            <div class="field">
                <label class="label">Имя</label>
                <input class="input" id="set-name" maxlength="50" placeholder="Как к тебе обращаться?" value="${esc(s.name)}">
            </div>
            <div class="field">
                <label class="label">Тема оформления</label>
                <div class="flex gap-2">
                    <button class="btn ${s.theme === 'light' ? 'btn-primary' : 'btn-ghost'}" id="theme-light">Светлая</button>
                    <button class="btn ${s.theme === 'dark' ? 'btn-primary' : 'btn-ghost'}" id="theme-dark">Тёмная</button>
                </div>
            </div>
            <button class="btn btn-primary btn-full mt-3" id="save-settings">Сохранить настройки</button>
        </div>

        <div class="card mb-4">
            <div class="text-xs text-muted mb-2" style="font-weight:600;text-transform:uppercase;letter-spacing:0.04em">Аккаунт и данные</div>
            <button class="btn btn-danger btn-full" id="wipe-data">Очистить все данные</button>
        </div>`;
    refreshIcons();

    let chosenTheme = s.theme || 'light';

    $('#theme-light', root)?.addEventListener('click', () => {
        chosenTheme = 'light';
        applyTheme(chosenTheme);
        $('#theme-light', root).className = 'btn btn-primary';
        $('#theme-dark', root).className = 'btn btn-ghost';
    });

    $('#theme-dark', root)?.addEventListener('click', () => {
        chosenTheme = 'dark';
        applyTheme(chosenTheme);
        $('#theme-dark', root).className = 'btn btn-primary';
        $('#theme-light', root).className = 'btn btn-ghost';
    });

    $('#save-settings', root)?.addEventListener('click', async () => {
        const name = $('#set-name', root).value.trim().slice(0, 50);
        try {
            await api('/api/settings', {
                method: 'PUT',
                body: JSON.stringify({ name, theme: chosenTheme }),
            });
            await loadSettings();
            toast('Настройки сохранены');
            haptic(15);
        } catch (e) {
            toast(e.message, 'err');
        }
    });

    $('#wipe-data', root)?.addEventListener('click', () => {
        openModal({
            title: 'Очистить все данные?',
            content: `<p class="text-sm text-muted">Удалятся все настроения, заметки блокнота, история и настройки.</p>`,
            confirmText: 'Очистить',
            danger: true,
            onConfirm: async close => {
                try {
                    await api('/api/account', { method: 'DELETE' });
                    state.settings = null;
                    close();
                    toast('Данные очищены');
                    await renderMainApp();
                } catch (e) {
                    toast(e.message, 'err');
                }
            },
        });
    });
}

/* ========== INIT ========== */
async function init() {
    await loadSettings();
    render();
    refreshIcons();
}

init();