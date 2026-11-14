// 스킬에서 이어지는 페이지 (<body data-page>): weapon = /weapon/{id} 무기 목록 · titans = /titan/{스킬} 타이탄 목록 · titan = /titan/{스킬}/{타이탄}
const { esc, json, mc } = GCB;
const [, , first, second] = location.pathname.split('/').map(decodeURIComponent);
const title = new URLSearchParams(location.search).get('name');
const img = (src, cls) => (src ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" onerror="this.remove()">` : '');
const skill = (type, s, extra = '') => `<article class="skill"><div class="skill-head"><span class="skill-type">${type}</span><h3 class="skill-name">${esc(s.name || '이름 없음')}</h3></div><div class="mc-text">${mc(s.description)}</div>${extra}</article>`;

// 무기를 원거리 | 근접 두 줄로 나눠 보여 줄 무기 묶음 (서버 데이터엔 구분이 없어 사이트에서 정함)
//   울트라마린 워기어: 원거리 하나 + 근접 하나, 파워피스트를 고르면 원거리는 볼트 피스톨로 고정
const ARMORY = {
    spacemarine: {
        lanes: [['ranged', '원거리', ['bolter', 'heavybolter', 'melta', 'boltpistol']], ['melee', '근접', ['chainsword', 'powersword', 'thunderhammer', 'powerfist']]],
        pair: { boltpistol: 'powerfist', powerfist: 'boltpistol' },
        pairTip: '파워피스트를 고르면 원거리 무기는 볼트 피스톨로 고정됩니다',
    },
};
const GLYPH = {
    ranged: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="8" cy="8" r="4.8"/><path d="M8 .8v4.4M8 10.8v4.4M.8 8h4.4M10.8 8h4.4"/></svg>',
    melee: '<svg viewBox="0 0 16 16" fill="currentColor"><g transform="rotate(45 8 8)"><path d="M8 .3l1.5 2.2v8H6.5v-8z"/><rect x="4.2" y="10.5" width="7.6" height="1.6" rx=".6"/><rect x="7.25" y="12.1" width="1.5" height="2.3"/><circle cx="8" cy="14.9" r="1.05"/></g></svg>',
    pair: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"><g transform="rotate(-45 8 8)"><rect x="1" y="5.4" width="8.2" height="5.2" rx="2.6"/><rect x="6.8" y="5.4" width="8.2" height="5.2" rx="2.6"/></g></svg>',
};

function armory(list, { lanes, pair, pairTip }) {
    const byId = Object.fromEntries(list.map(w => [w.id, w]));
    const laneOf = Object.fromEntries(lanes.flatMap(([key, , ids]) => ids.map(id => [id, key])));
    if (!list.every(w => laneOf[w.id])) return null; // 묶음에 없는 새 무기가 생기면 그냥 목록으로
    const icons = list.some(w => w.img);
    const weapon = (w, lane) => {
        const mate = byId[pair[w.id]];
        return `<article class="wpn${mate ? ' is-pair' : ''}">
            ${icons ? `<div class="wpn-icon">${w.img ? img(w.img, '') : GLYPH[lane]}</div>` : ''}
            <h3 class="wpn-name">${esc(w.name || w.id)}${mate ? `<span class="wpn-pair lane-${laneOf[mate.id]}" data-tip="${esc(pairTip)}">${GLYPH.pair}${esc(mate.name)}</span>` : ''}</h3>
            <div class="mc-text">${mc(w.description)}</div></article>`;
    };
    document.querySelector('main').classList.remove('page-narrow');
    // 두 줄의 같은 칸끼리 높이를 맞춘다 (머리 1칸 + 무기 칸) → 짝 무기가 같은 높이에 나란히
    return `<div class="armory" style="--rows:${1 + Math.max(...lanes.map(([, , ids]) => ids.length))}">${lanes.map(([key, label, ids]) => `<section class="card lane lane-${key}">
        <h2 class="lane-head"><i>${GLYPH[key]}</i>${label}</h2>${ids.filter(id => byId[id]).map(id => weapon(byId[id], key)).join('')}</section>`).join('')}</div>`;
}

const PAGES = {
    async weapon() {
        const list = await json(`/data/weapons/${encodeURIComponent(first)}.json`);
        document.getElementById('page-title').textContent = title || first;
        if (!list?.length) return null;
        return (ARMORY[first] && armory(list, ARMORY[first])) || list.map(w => `<article class="card entry">${img(w.img, 'entry-img')}
            <div><h2>${esc(w.name || w.id)}</h2><div class="mc-text">${mc(w.description)}</div></div></article>`).join('');
    },
    async titans() {
        const data = await json('/data/titans.json');
        if (title) document.getElementById('page-title').textContent = title;
        const pistol = data?.smartPistol;
        return data?.titans?.length && data.titans.map(t => `<a class="card titan-card" href="/titan/${encodeURIComponent(first)}/${encodeURIComponent(t.id)}?name=${encodeURIComponent(t.name)}">
            ${img(t.img, 'titan-img')}<h2>${esc(t.name)}</h2><div class="mc-text">${mc(t.description)}</div></a>`).join('')
            + (pistol ? `<article class="card titan-card"><h2>${esc(pistol.name || '스마트 피스톨')}</h2><div class="mc-text">${mc(pistol.description)}</div></article>` : '');
    },
    async titan() {
        const t = await json(`/data/titans/${encodeURIComponent(second)}.json`);
        if (!t) { document.getElementById('titan-hero').hidden = true; return null; }
        const name = title || t.name || second;
        document.title = `${name} - GCB.gg`;
        document.getElementById('titan-hero').innerHTML = `${img(t.img, 'char-portrait')}<div class="char-title"><h1>${esc(name)}</h1><div class="mc-text">${mc(t.description)}</div></div>`;
        return [
            t.passive && skill('패시브', t.passive),
            ...t.skills.map((s, i) => skill(`스킬 ${i + 1}`, s)),
            t.weapon && skill('기본 공격', t.weapon, img(t.weapon.img, 'entry-img')),
        ].filter(Boolean).join('');
    },
};

const html = await PAGES[document.body.dataset.page]();
document.getElementById('entries').innerHTML = html || '<div class="empty">정보를 찾을 수 없습니다.</div>';
