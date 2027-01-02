const crypto = require('crypto');
const express = require('express');
const { getPrismaClient } = require('../services/prisma');
const { isMaster, timingSafeStringEqual } = require('../utils/author');
const { readLink } = require('../utils/patchLink');

// 창작 패치: 창작 캐릭터 배틀 서버를 켠 날에만 여는 임시 접수 탭.
// 부주인(또는 그 AI)이 서버 열쇠로 열면, 게임 서버의 /건의 로 받은 본인 전용 주소로 들어온 사람이 글을 쓴다.
// 다음에 새로 열 때 앞의 글은 모두 지워진다.
// 서버 열쇠(PatchDesk.key)는 건의.sk 에 적는 값 하나로, 본인 전용 주소의 서명과 탭 관리에 함께 쓴다.
const router = express.Router();
const DESK_ID = 1;
const AUTO_CLOSE_MS = 12 * 60 * 60 * 1000;
const MAX_FILES = 8;
const MAX_TOTAL_CHARS = 400 * 1000;
const FILE_NAME = /^[\w가-힣ㄱ-ㅎ .()+-]{1,80}\.(sk|ya?ml|json|txt)$/;
const STATUSES = ['open', 'closed', 'rejected'];
const LIST_FIELDS = { id: true, character: true, title: true, content: true, uuid: true, name: true, status: true, reply: true, createdAt: true, updatedAt: true };

const fail = (res, status, error) => res.status(status).json({ error });
const text = (value, max) => (typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max ? value.trim() : null);
const isOpen = desk => !!desk?.openedAt && !desk.closedAt && Date.now() - desk.openedAt.getTime() < AUTO_CLOSE_MS;

// 머리글에는 한글을 못 실으므로 화면은 encodeURIComponent 로 보낸다
function header(req, name) {
    const sent = req.get(name) || '';
    try {
        return decodeURIComponent(sent);
    } catch (error) {
        return sent;
    }
}
const author = (req, desk) => readLink(header(req, 'x-patch-link'), desk?.key);
const sentKey = req => header(req, 'x-patch-key');
const isManager = (req, desk) => isMaster(sentKey(req)) || (!!desk && timingSafeStringEqual(sentKey(req), desk.key));
const newKey = () => crypto.randomBytes(32).toString('hex');

const handle = work => async (req, res) => {
    try {
        const prisma = getPrismaClient();
        await work(req, res, prisma, await prisma.patchDesk.findUnique({ where: { id: DESK_ID } }));
    } catch (error) {
        console.error('❌ [서버] 창작 패치 오류:', error);
        fail(res, 500, '처리하지 못했습니다.');
    }
};

const managerOnly = work => handle((req, res, prisma, desk) => (isManager(req, desk) ? work(req, res, prisma) : fail(res, 403, '비밀번호나 열쇠가 맞지 않습니다.')));
const masterOnly = work => handle((req, res, prisma) => (isMaster(sentKey(req)) ? work(req, res, prisma) : fail(res, 403, '관리자 비밀번호가 아닙니다.')));

// 첨부를 검사해 [{ name, text }] 로. 이상하면 { error }
function parseFiles(files) {
    if (!Array.isArray(files) || files.length > MAX_FILES) return { error: `파일은 ${MAX_FILES}개까지 올릴 수 있습니다.` };
    const names = new Set();
    let total = 0;
    for (const file of files) {
        const { name, text: body } = file || {};
        if (typeof name !== 'string' || !FILE_NAME.test(name)) return { error: '파일은 .sk .yml .json .txt 만 올릴 수 있습니다.' };
        if (typeof body !== 'string' || body.includes('\0')) return { error: `${name}: 글자 파일이 아닙니다.` };
        if (names.has(name.toLowerCase())) return { error: `${name}: 같은 이름의 파일이 둘입니다.` };
        names.add(name.toLowerCase());
        total += body.length;
    }
    if (total > MAX_TOTAL_CHARS) return { error: '파일이 너무 큽니다. 모두 합쳐 40만 자까지입니다.' };
    return { files: files.map(({ name, text: body }) => ({ name, text: body })) };
}

router.get('/', handle(async (req, res, prisma, desk) => {
    const requests = await prisma.patchRequest.findMany({ orderBy: { id: 'desc' }, take: 300, select: { ...LIST_FIELDS, files: true } });
    const { uuid, name } = author(req, desk);
    res.json({
        open: isOpen(desk),
        me: uuid ? { uuid, name } : null,
        openedAt: desk ? desk.openedAt : null,
        requests: requests.map(({ files, ...request }) => ({ ...request, files: files.map(file => ({ name: file.name, size: file.text.length })) })),
    });
}));

router.get('/:id', handle(async (req, res, prisma) => {
    const request = await prisma.patchRequest.findUnique({ where: { id: Number(req.params.id) || 0 }, select: { ...LIST_FIELDS, files: true } });
    if (!request) return fail(res, 404, '글을 찾을 수 없습니다.');
    res.json(request);
}));

router.post('/', handle(async (req, res, prisma, desk) => {
    const body = req.body || {};
    const character = text(body.character, 40);
    const title = text(body.title, 100);
    const content = text(body.content, 3000);
    if (!character) return fail(res, 400, '캐릭터는 1~40자로 입력하세요.');
    if (!title) return fail(res, 400, '제목은 1~100자로 입력하세요.');
    if (!content) return fail(res, 400, '내용은 1~3000자로 입력하세요.');
    const { files, error } = parseFiles(body.files || []);
    if (error) return fail(res, 400, error);
    const { uuid, name, error: linkError } = author(req, desk);
    if (linkError) return fail(res, 401, linkError);

    if (!isOpen(desk)) return fail(res, 409, '지금은 접수를 받지 않습니다.');
    const recent = await prisma.patchRequest.count({ where: { uuid, createdAt: { gt: new Date(Date.now() - 10 * 60 * 1000) } } });
    if (recent >= 10) return fail(res, 429, '너무 많은 요청입니다. 10분 후 다시 시도해주세요.');

    const { id } = await prisma.patchRequest.create({ data: { character, title, content, files, uuid, name } });
    res.json({ success: true, id });
}));

router.delete('/:id', handle(async (req, res, prisma, desk) => {
    const where = { id: Number(req.params.id) || 0 };
    const request = await prisma.patchRequest.findUnique({ where });
    if (!request) return fail(res, 404, '글을 찾을 수 없습니다.');
    if (!isManager(req, desk) && author(req, desk).uuid !== request.uuid) return fail(res, 403, '본인이 쓴 글만 지울 수 있습니다.');
    await prisma.patchRequest.delete({ where });
    res.json({ success: true });
}));

// 새로 열기 = 앞의 글을 모두 지우고 시작
router.post('/desk/open', managerOnly(async (req, res, prisma) => {
    const fresh = { openedAt: new Date(), closedAt: null };
    await prisma.$transaction([
        prisma.patchRequest.deleteMany({}),
        prisma.patchDesk.upsert({ where: { id: DESK_ID }, create: { id: DESK_ID, key: newKey(), ...fresh }, update: fresh }),
    ]);
    res.json({ success: true });
}));

router.post('/desk/close', managerOnly(async (req, res, prisma) => {
    await prisma.patchDesk.updateMany({ where: { id: DESK_ID, closedAt: null }, data: { closedAt: new Date() } });
    res.json({ success: true });
}));

// 서버 열쇠 보기 / 새로 만들기(새어 나갔을 때. 앞의 열쇠와 주소는 모두 못 쓰게 된다)
const sendKey = renew => masterOnly(async (req, res, prisma) => {
    const key = newKey();
    const desk = await prisma.patchDesk.upsert({ where: { id: DESK_ID }, create: { id: DESK_ID, key }, update: renew ? { key } : {} });
    res.json({ key: desk.key });
});
router.get('/desk/key', sendKey(false));
router.post('/desk/key', sendKey(true));

router.patch('/:id', managerOnly(async (req, res, prisma) => {
    const { status, reply } = req.body || {};
    if (!STATUSES.includes(status)) return fail(res, 400, '상태는 open · closed · rejected 중 하나입니다.');
    if (reply !== undefined && (typeof reply !== 'string' || reply.length > 1000)) return fail(res, 400, '답글은 1000자까지입니다.');
    const { count } = await prisma.patchRequest.updateMany({ where: { id: Number(req.params.id) || 0 }, data: { status, ...(reply === undefined ? {} : { reply: reply.trim() || null }) } });
    if (!count) return fail(res, 404, '글을 찾을 수 없습니다.');
    res.json({ success: true });
}));

module.exports = router;
