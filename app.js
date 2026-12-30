/* =========================================================
   DAILY MOOD — Vanilla JS SPA (localStorage, без раздела Поделиться)
   ========================================================= */

const STORAGE_KEY = 'daily_mood_spa_v1';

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
    { id: 'calendar', icon: 'calendar-days', label: 'Календарь', hash: '#/calendar' },
    { id: 'stats', icon: 'bar-chart-3', label: 'Статистика', hash: '#/stats' },
    { id: 'settings', icon: 'settings', label: 'Ещё', hash: '#/settings' },
];

const DEFAULT_SETTINGS = {
    name: '',
    theme: 'light',
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ========== STORAGE ========== */
function createDefaultDb() {
    return {
        settings: { ...DEFAULT_SETTINGS },
        moods: [],
        notebook: [],
        seq: 1,
    };
}

function readDb() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return createDefaultDb();
        const parsed = JSON.parse(raw);
        return {
            ...createDefaultDb(),
            ...parsed,
            settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
            moods: Array.isArray(parsed.moods) ? parsed.moods : [],
            notebook: Array.isArray(parsed.notebook) ? parsed.notebook : [],
            seq: Number(parsed.seq) || 1,
        };
    } catch {
        return createDefaultDb();
    }
}

function writeDb(db) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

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

/* ========== LOCAL API ========== */
async function api(path, opts = {}) {
    const method = (opts.method || 'GET').toUpperCase();
    const url = new URL(path, window.location.origin);
    const cleanPath = url.pathname;
    const body = opts.body ? JSON.parse(opts.body) : {};
    const db = readDb();

    if (cleanPath === '/api/settings') {
        if (method === 'GET') return { ...db.settings };
        if (method === 'PUT' || method === 'PATCH') {
            db.settings = { ...db.settings, ...body };
            writeDb(db);
            return { ...db.settings };
        }
    }

    if (cleanPath === '/api/moods') {
        if (method === 'GET') {
            const from_ = url.searchParams.get('from_');
            const to = url.searchParams.get('to');
            let list = [...db.moods];
            if (from_) {
                const fromTime = new Date(from_).getTime();
                list = list.filter(m => new Date(m.created_at).getTime() >= fromTime);
            }
            if (to) {
                const toTime = new Date(to).getTime();
                list = list.filter(m => new Date(m.created_at).getTime() <= toTime);
            }
            return list;
        }
        if (method === 'POST') {
            const now = new Date().toISOString();
            const item = {
                id: db.seq++,
                mood: body.mood,
                note: body.note || '',
                created_at: now,
                updated_at: now,
            };
            db.moods.unshift(item);
            writeDb(db);
            return item;
        }
    }

    const moodMatch = cleanPath.match(/^\/api\/moods\/(\d+)$/);
    if (moodMatch && (method === 'PUT' || method === 'PATCH')) {
        const id = Number(moodMatch[1]);
        const item = db.moods.find(m => m.id === id);
        if (!item) throw new Error('Запись настроения не найдена');
        item.mood = body.mood ?? item.mood;
        item.note = body.note !== undefined ? body.note : item.note;
        item.updated_at = new Date().toISOString();
        writeDb(db);
        return item;
    }

    if (cleanPath === '/api/notebook') {
        if (method === 'GET') return [...db.notebook];
        if (method === 'POST') {
            const now = new Date().toISOString();
            const item = {
                id: db.seq++,
                title: body.title || '',
                content: body.content || '',
                created_at: now,
                updated_at: now,
            };
            db.notebook.unshift(item);
            writeDb(db);
            return item;
        }
    }

    const nbMatch = cleanPath.match(/^\/api\/notebook\/(\d+)$/);
    if (nbMatch) {
        const id = Number(nbMatch[1]);
        if (method === 'PUT' || method === 'PATCH') {
            const item = db.notebook.find(e => e.id === id);
            if (!item) throw new Error('Запись не найдена');
            item.title = body.title !== undefined ? body.title : item.title;
            item.content = body.content !== undefined ? body.content : item.content;
            item.updated_at = new Date().toISOString();
            writeDb(db);
            return item;
        }
        if (method === 'DELETE') {
            db.notebook = db.notebook.filter(e => e.id !== id);
            writeDb(db);
            return { ok: true };
        }
    }

    throw new Error(`Неизвестный маршрут: ${method} ${cleanPath}`);
}

/* ========== TOAST ========== */
function toast(text, kind = 'ok') {
    const container = $('#toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    const icons = { ok: 'check-circle-2', err: 'alert-circle', info: 'info' };
    el.innerHTML = `<i data-lucide="${icons[kind] || 'info'}" style="width:16px;height:16px"></i><span>${esc(text)}</span>`;
    container.appendChild(el);
    refreshIcons();
    setTimeout(() => {
        el.style.transition = 'opacity 0.25s';
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 250);
    }, 2800);
}

/* ========== MODAL ========== */
function openModal({ title, content, onConfirm, confirmText = 'Готово', cancelText = 'Отмена', danger = false }) {
    const root = $('#modal-root');
    if (!root) return () => {};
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
    root.appendChild(wrap);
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
document.addEventListener('DOMContentLoaded', render);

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
    const app = $('#app');
    if (!app) return;
    if (!state.settings) await loadSettings();
    app.classList.add('with-nav');
    const view = state.currentView;
    app.innerHTML = `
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
    const target = $('#main-screen');
    const map = {
        home: renderHome,
        notebook: renderNotebook,
        calendar: renderCalendar,
        stats: renderStats,
        settings: renderSettings,
    };
    await (map[view] || renderHome)(target);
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
        const d = new Date();
        d.setDate(d.getDate() - i);
        if (daySet.has(dayKey(d))) streak++;
        else if (i > 0) break;
    }

    const recent = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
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
            <button class="btn btn-primary btn-full" id="save-mood">Сохранить</button>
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

    const saveBtn = $('#save-mood', form);
    saveBtn.textContent = prefill?.id ? 'Обновить' : 'Сохранить';
    saveBtn.addEventListener('click', () => submitMood(selected, prefill?.id));
}

async function submitMood(mood, existingId = null) {
    if (!mood) return;
    const note = $('#mood-note')?.value.trim() || '';
    try {
        if (existingId) {
            await api(`/api/moods/${existingId}`, {
                method: 'PUT', body: JSON.stringify({ mood, note }),
            });
        } else {
            await api('/api/moods', {
                method: 'POST', body: JSON.stringify({ mood, note }),
            });
        }
        haptic(20);
        toast('Сохранено 💜');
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
                    <div class="item-date">${fmtDate(e.created_at, true)}${e.updated_at && e.updated_at !== e.created_at ? ' · изм.' : ''}</div>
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
            if (!entry) return;
            item.querySelector('[data-act="edit"]')?.addEventListener('click', () => openEditEntry(entry));
            item.querySelector('[data-act="delete"]')?.addEventListener('click', () => deleteEntry(entry));
        });
    };

    const openNewEntry = () => {
        openEntryModal(null, async () => { await renderNotebook(root); refreshIcons(); });
    };

    const openEditEntry = entry => {
        openEntryModal(entry, async () => { await renderNotebook(root); refreshIcons(); });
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
                    const idx = entries.findIndex(e => e.id === entry.id);
                    if (idx !== -1) entries.splice(idx, 1);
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
    const modalRoot = $('#modal-root');
    if (!modalRoot) return;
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
    modalRoot.appendChild(wrap);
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
                    await onDone?.();
                } catch (e) { toast(e.message, 'err'); }
            })();
        }
    });
}

/* ========== CALENDAR ========== */
async function renderCalendar(root) {
    const cursor = state.calendarMonth;
    const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1, 0, 0, 0, 0);
    const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 23, 59, 59, 999);

    const fromIso = monthStart.toISOString();
    const toIso = monthEnd.toISOString();

    const moods = await api(`/api/moods?from_=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`).catch(() => []);
    const byDay = {};
    moods.forEach(m => {
        const k = dayKey(m.created_at);
        if (!byDay[k]) byDay[k] = [];
        byDay[k].push(m);
    });

    const monthName = cursor.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
    const firstWeekday = (monthStart.getDay() + 6) % 7;
    const totalDays = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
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
        const d = new Date(last);
        d.setDate(d.getDate() + 1);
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
                <h2>${esc(monthName)}</h2>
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
                    </button>`;
                }).join('')}
            </div>

            <div class="calendar-legend">
                <div class="legend-item"><span class="legend-dot" style="background:var(--accent)"></span> сегодня</div>
            </div>
        </div>

        ${selLabel ? `
        <div class="card">
            <div style="font-weight:600;margin-bottom:10px">${esc(selLabel)}</div>
            ${selMoods.length === 0
                ? `<div class="text-sm text-muted">Записей настроения за этот день нет</div>`
                : `<div class="stagger">${selMoods.map(m => {
                    const info = moodInfo(m.mood);
                    return `<div class="list-item">
                        <div class="item-content">
                            <div class="item-title">${info.emoji} ${esc(info.label)}</div>
                            ${m.note ? `<div class="item-text">${esc(m.note)}</div>` : ''}
                        </div>
                    </div>`;
                }).join('')}</div>`}
        </div>` : ''}`;

    $('#cal-prev', root)?.addEventListener('click', async () => {
        state.calendarMonth = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1);
        await renderCalendar(root);
        refreshIcons();
    });
    $('#cal-next', root)?.addEventListener('click', async () => {
        state.calendarMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
        await renderCalendar(root);
        refreshIcons();
    });
    $$('.cal-day', root).forEach(btn => {
        btn.addEventListener('click', async () => {
            state.selectedCalendarDay = new Date(btn.dataset.ts);
            await renderCalendar(root);
            refreshIcons();
        });
    });
}

/* ========== STATS ========== */
async function renderStats(root) {
    const allMoods = await api('/api/moods').catch(() => []);
    const range = state.statsRange || 7;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - range);
    cutoff.setHours(0, 0, 0, 0);

    const items = allMoods.filter(m => new Date(m.created_at).getTime() >= cutoff.getTime());
    const counts = {};
    MOODS.forEach(m => { counts[m.key] = 0; });
    items.forEach(m => {
        if (counts[m.mood] !== undefined) counts[m.mood]++;
    });

    const total = items.length;
    const avgScore = total
        ? (items.reduce((sum, m) => sum + moodInfo(m.mood).score, 0) / total).toFixed(1)
        : '—';

    root.innerHTML = `
        <div class="page-header"><div><h1>Статистика</h1></div></div>

        <div class="flex gap-2 mb-4">
            ${[7, 14, 30].map(d => `
                <button class="btn ${range === d ? 'btn-primary' : 'btn-ghost'} range-btn" data-days="${d}">${d} дней</button>
            `).join('')}
        </div>

        <div class="card-elevated mb-4">
            <div class="text-xs text-muted mb-1">Всего отметок</div>
            <div style="font-size:24px;font-weight:700">${total}</div>
            <div class="text-xs text-muted mt-2">Средний балл настроения: <b>${avgScore}</b> / 5</div>
        </div>

        <div class="card">
            ${total === 0
                ? renderEmpty('📊', 'Пока нет данных', 'Отмечай настроение на главной, чтобы видеть статистику')
                : MOODS.map(m => {
                    const c = counts[m.key];
                    const pct = Math.round((c / total) * 100);
                    return `<div class="mb-3">
                        <div class="flex justify-between text-sm mb-1">
                            <span>${m.emoji} ${esc(m.label)}</span>
                            <span class="text-muted">${c} (${pct}%)</span>
                        </div>
                        <div style="height:8px;border-radius:999px;background:var(--muted);overflow:hidden">
                            <div style="width:${pct}%;height:100%;background:${m.color}"></div>
                        </div>
                    </div>`;
                }).join('')}
        </div>`;

    $$('.range-btn', root).forEach(btn => {
        btn.addEventListener('click', async () => {
            state.statsRange = Number(btn.dataset.days);
            await renderStats(root);
            refreshIcons();
        });
    });
}

/* ========== SETTINGS ========== */
async function renderSettings(root) {
    const s = { ...DEFAULT_SETTINGS, ...(state.settings || {}) };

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
                    <button class="btn ${s.theme === 'light' ? 'btn-primary' : 'btn-ghost'} theme-btn" data-theme="light">Светлая</button>
                    <button class="btn ${s.theme === 'dark' ? 'btn-primary' : 'btn-ghost'} theme-btn" data-theme="dark">Тёмная</button>
                </div>
            </div>

            <button class="btn btn-primary btn-full" id="set-save">Сохранить настройки</button>
        </div>

        <div class="card">
            <div style="font-weight:600;margin-bottom:6px">Хранение данных</div>
            <p class="text-xs text-muted mb-3">Все записи хранятся локально в этом браузере.</p>
            <button class="btn btn-ghost" id="set-reset" style="color:var(--danger,#c93b3b)">Очистить все данные</button>
        </div>`;

    let chosenTheme = s.theme || 'light';
    $$('.theme-btn', root).forEach(btn => {
        btn.addEventListener('click', () => {
            chosenTheme = btn.dataset.theme;
            applyTheme(chosenTheme);
            $$('.theme-btn', root).forEach(b => {
                b.className = `btn ${b.dataset.theme === chosenTheme ? 'btn-primary' : 'btn-ghost'} theme-btn`;
            });
        });
    });

    $('#set-save', root)?.addEventListener('click', async () => {
        const updated = {
            ...s,
            name: $('#set-name', root).value.trim(),
            theme: chosenTheme,
        };
        state.settings = await api('/api/settings', {
            method: 'PUT',
            body: JSON.stringify(updated),
        });
        applyTheme(state.settings.theme);
        toast('Настройки сохранены');
        haptic(15);
    });

    $('#set-reset', root)?.addEventListener('click', () => {
        openModal({
            title: 'Очистить все данные?',
            content: `<p class="text-sm text-muted">Все записи настроений и блокнота будут удалены из этого браузера.</p>`,
            confirmText: 'Очистить',
            danger: true,
            onConfirm: close => {
                localStorage.removeItem(STORAGE_KEY);
                state.settings = { ...DEFAULT_SETTINGS };
                applyTheme(state.settings.theme);
                close();
                toast('Данные очищены');
                renderMainApp();
            },
        });
    });
}
