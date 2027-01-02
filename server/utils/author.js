const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../../config');
const { getClientIp, extractIpv4, getIpv4Prefix } = require('./ip');

function timingSafeStringEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const aBuf = Buffer.from(a);
    const bBuf = Buffer.from(b);
    if (aBuf.length !== bBuf.length) return false;
    return crypto.timingSafeEqual(aBuf, bBuf);
}

// 유동 작성자 검증 (닉네임/비밀번호/IP) — 실패하면 { error }
function parseAnonAuthor(req) {
    const { nickname, password } = req.body || {};

    const rawNick = typeof nickname === 'string' ? nickname.trim() : '';
    if (rawNick.length > 15) {
        return { error: '닉네임은 15자 이하로 입력하세요.' };
    }
    if (/\s/.test(rawNick)) {
        return { error: '닉네임에 공백을 포함할 수 없습니다.' };
    }
    if (typeof password !== 'string' || !/^[a-zA-Z0-9]{4}$/.test(password)) {
        return { error: '비밀번호는 영문/숫자 4자입니다.' };
    }

    const ipv4 = extractIpv4(getClientIp(req));
    if (!ipv4) {
        return { error: 'IPv4 환경에서만 작성할 수 있습니다.' };
    }

    return {
        nickname: rawNick || config.defaultCommentNickname || 'ㅇㅇ',
        password,
        ipv4,
        ipPrefix: getIpv4Prefix(ipv4),
    };
}

function isMaster(password) {
    return !!config.masterPassword && timingSafeStringEqual(password, config.masterPassword);
}

// 작성자 비밀번호 또는 관리자(마스터) 비밀번호면 삭제 가능
async function canDelete(password, passwordHash) {
    return isMaster(password) || bcrypt.compare(password, passwordHash);
}

module.exports = { timingSafeStringEqual, parseAnonAuthor, isMaster, canDelete };
