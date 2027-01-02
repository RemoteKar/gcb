const crypto = require('crypto');

// 게임 서버의 /건의 가 주는 본인 전용 주소: uuid.만료초.서명.닉네임
const LINK = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.(\d{10})\.([0-9a-f]{64})\.([\w.*-]{1,20})$/;

// 맞는 주소면 { uuid, name }, 아니면 { error }
function readLink(link, key) {
    const parts = LINK.exec(link || '');
    if (!parts || !key) return { error: '게임 서버에서 /건의 를 치고, 나오는 주소로 들어와 주세요.' };
    const [, uuid, expires, signature, name] = parts;
    const expected = crypto.createHmac('sha256', key).update(`${uuid}.${expires}.${name}`).digest('hex');
    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return { error: '올바른 주소가 아닙니다. 게임 서버에서 /건의 를 다시 쳐 주세요.' };
    if (Number(expires) * 1000 < Date.now()) return { error: '주소의 시간이 지났습니다. 게임 서버에서 /건의 를 다시 쳐 주세요.' };
    return { uuid, name };
}

module.exports = { readLink };
