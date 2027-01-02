// 창작 패치: 서버를 켠 날에만 여는 임시 접수 탭 (서버 쪽 = server/routes/patches.js)
document.addEventListener('DOMContentLoaded', () => {
    const ADMIN_KEY = 'gcb_patch_admin';
    const LINK_KEY = 'gcb_patch_link';
    const REFRESH_MS = 30 * 1000;
    const STATUS = { open: '열림', closed: '닫힘', rejected: '거절' };
    const STATUS_CLASS = { open: 'open', closed: 'resolved', rejected: 'rejected' };
    const $ = id => document.getElementById(id);
    const esc = GCB.esc;

    let desk = { open: false, me: null, requests: [] };
    let status = 'open';
    let shown = null;
    let password = '';
    let link = location.hash.slice(1);
    try {
        password = sessionStorage.getItem(ADMIN_KEY) || '';
        if (link) localStorage.setItem(LINK_KEY, link);
        link = localStorage.getItem(LINK_KEY) || '';
    } catch (e) { }
    if (location.hash) history.replaceState(null, '', location.pathname); // 본인 전용 주소가 주소창에 남아 공유되지 않게

    async function call(path, method, body) {
        const res = await fetch(`/api/patches${path}`, { method, headers: { 'Content-Type': 'application/json', ...(password ? { 'x-patch-key': encodeURIComponent(password) } : {}), ...(link ? { 'x-patch-link': link } : {}) }, body: body && JSON.stringify(body) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Object.assign(new Error(data.error || '처리하지 못했습니다.'), { status: res.status });
        return data;
    }

    const time = value => new Date(value).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const size = chars => (chars < 1000 ? `${chars}자` : `${(chars / 1000).toFixed(1)}천 자`);
    const popup = (id, open) => { $(id).style.display = open ? 'flex' : 'none'; };

    // ---- 목록 ----
    async function load() {
        try {
            desk = await call('', 'GET');
            render();
        } catch (error) {
            $('patch-list').innerHTML = '<p class="loading-text">목록을 불러올 수 없습니다.</p>';
        }
    }

    function render() {
        $('desk-state').textContent = desk.open ? '접수 중' : '쉬는 중';
        $('desk-state').className = `feedback-label feedback-status-${desk.open ? 'open' : 'closed'}`;
        $('desk-note').textContent = desk.open
            ? `창작 캐릭터 배틀의 수정본을 받고 있습니다. ${desk.me ? '확인된 것은 이번 판이 끝난 뒤 적용됩니다.' : '글을 쓰려면 게임 서버에서 /건의 를 치고, 나오는 주소로 들어오세요.'}`
            : '지금은 접수를 받지 않습니다. 서버가 열리면 다시 시작합니다.';
        $('write-btn').hidden = !desk.open || !desk.me;
        $('patch-author').innerHTML = desk.me ? `${GCB.avatar(desk.me.uuid, 28)} <b>${esc(desk.me.name)}</b> 님으로 씁니다.` : '';
        document.querySelectorAll('.status-tabs button').forEach(button => {
            button.classList.toggle('active', button.dataset.status === status);
            button.querySelector('.tab-count').textContent = desk.requests.filter(request => request.status === button.dataset.status).length;
        });
        const requests = desk.requests.filter(request => request.status === status);
        $('patch-list').innerHTML = requests.map(request => `
            <div class="feedback-item patch-item" data-id="${request.id}">
                <span class="feedback-label feedback-label-gcbc">${esc(request.character)}</span>
                <span class="feedback-item-title">${esc(request.title)}${request.files.length ? ` <small>파일 ${request.files.length}</small>` : ''}</span>
                <span class="feedback-item-author">${esc(request.name)}</span>
                <span class="feedback-item-date">${time(request.createdAt)}</span>
            </div>`).join('') || `<p class="loading-text">${STATUS[status]} 상태인 글이 없습니다.</p>`;
    }

    // ---- 상세 ----
    async function show(id) {
        shown = await call(`/${id}`, 'GET');
        $('detail-character').textContent = shown.character;
        $('detail-status').textContent = STATUS[shown.status];
        $('detail-status').className = `feedback-label feedback-status-${STATUS_CLASS[shown.status]}`;
        $('detail-date').textContent = time(shown.createdAt);
        $('detail-title').textContent = shown.title;
        $('detail-body').textContent = shown.content;
        $('detail-author').innerHTML = `${GCB.avatar(shown.uuid, 20)} ${esc(shown.name)}`;
        $('detail-delete').hidden = !password && desk.me?.uuid !== shown.uuid;
        $('detail-reply').hidden = !shown.reply;
        $('detail-reply').textContent = shown.reply || '';
        $('reply-input').value = shown.reply || '';
        $('detail-files').innerHTML = shown.files.map((file, index) => `
            <details><summary><b>${esc(file.name)}</b> <span>${size(file.text.length)}</span> <button type="button" class="btn btn-xs" data-save="${index}">내려받기</button></summary><pre>${esc(file.text)}</pre></details>`).join('');
        $('detail-admin').querySelectorAll('button').forEach(button => { button.hidden = button.dataset.status === shown.status; });
        popup('detail-popup', true);
    }

    function save(file) {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([file.text], { type: 'text/plain;charset=utf-8' }));
        link.download = file.name;
        link.click();
        URL.revokeObjectURL(link.href);
    }

    // ---- 관리자 ----
    function setManager(value) {
        password = value;
        try {
            if (value) sessionStorage.setItem(ADMIN_KEY, value);
            else sessionStorage.removeItem(ADMIN_KEY);
        } catch (e) { }
        $('admin-btn').textContent = value ? '관리자 끝내기' : '관리자';
        $('desk-admin').hidden = !value;
        $('detail-admin').hidden = !value;
    }

    async function manage(work) {
        try {
            await work();
            await load();
        } catch (error) {
            if (error.status === 403) setManager('');
            alert(error.message);
        }
    }

    $('admin-btn').addEventListener('click', () => {
        if (password) return setManager('');
        const value = prompt('관리자 비밀번호나 서버 열쇠를 입력하세요.');
        if (value) setManager(value);
    });
    $('desk-open').addEventListener('click', () => {
        if (desk.requests.length && !confirm(`지금 있는 글 ${desk.requests.length}개를 모두 지우고 새로 엽니다.`)) return;
        manage(() => call('/desk/open', 'POST'));
    });
    $('desk-close').addEventListener('click', () => manage(() => call('/desk/close', 'POST')));
    const showKey = async method => { prompt('건의.sk 의 key 에 넣을 열쇠입니다.', (await call('/desk/key', method)).key); };
    $('desk-key').addEventListener('click', () => manage(() => showKey('GET')));
    $('desk-key-renew').addEventListener('click', () => confirm('앞의 열쇠는 못 쓰게 됩니다. 건의.sk 에 새 열쇠를 넣어야 합니다.') && manage(() => showKey('POST')));
    $('detail-admin').addEventListener('click', event => {
        const next = event.target.dataset.status;
        if (!next) return;
        manage(async () => {
            await call(`/${shown.id}`, 'PATCH', { status: next, reply: $('reply-input').value });
            popup('detail-popup', false);
        });
    });
    $('detail-delete').addEventListener('click', () => {
        if (!confirm('이 글을 지웁니다.')) return;
        call(`/${shown.id}`, 'DELETE').then(() => { popup('detail-popup', false); return load(); }).catch(error => alert(error.message));
    });

    // ---- 작성 ----
    $('patch-form').addEventListener('submit', async event => {
        event.preventDefault();
        const button = event.target.querySelector('button[type=submit]');
        const note = $('patch-status');
        button.disabled = true;
        note.textContent = '제출 중...';
        try {
            const files = await Promise.all([...$('patch-files').files].map(async file => ({ name: file.name, text: await file.text() })));
            await call('', 'POST', { character: $('patch-character').value, title: $('patch-title').value, content: $('patch-content').value, files });
            event.target.reset();
            note.textContent = '';
            popup('write-popup', false);
            status = 'open';
            await load();
        } catch (error) {
            note.textContent = error.message;
        }
        button.disabled = false;
    });

    // ---- 누르기 ----
    $('write-btn').addEventListener('click', () => popup('write-popup', true));
    document.querySelectorAll('.modal-overlay').forEach(overlay => overlay.addEventListener('click', event => {
        if (event.target === overlay || event.target.closest('.modal-close')) popup(overlay.id, false);
    }));
    document.querySelectorAll('.status-tabs button').forEach(button => button.addEventListener('click', () => { status = button.dataset.status; render(); }));
    $('patch-list').addEventListener('click', event => {
        const item = event.target.closest('[data-id]');
        if (item) show(item.dataset.id).catch(error => alert(error.message));
    });
    $('detail-files').addEventListener('click', event => {
        if (!event.target.dataset.save) return;
        event.preventDefault();
        save(shown.files[event.target.dataset.save]);
    });

    setManager(password);
    load();
    setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
});
