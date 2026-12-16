import { describe, expect, it } from 'vitest';
import { ipKey, ipNetwork, isVisitorId, newVisitorId } from '../src/auth/visitor.js';
import { currentMonth } from '../src/pdfs/limits.service.js';

describe('quem está do outro lado', () => {
  it('trata IPv4 igual, venha ele puro ou dentro de IPv6', () => {
    expect(ipNetwork('203.0.113.7')).toBe('203.0.113.7');
    expect(ipNetwork('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });

  it('junta os endereços IPv6 da mesma casa', () => {
    const home = ipNetwork('2001:db8:1:2:aaaa::1');
    expect(home).toBe('2001:db8:1:2');
    expect(ipNetwork('2001:db8:1:2:bbbb:cccc:dddd:eeee')).toBe(home);
    expect(ipNetwork('2001:db8:1:3::1')).not.toBe(home);
    expect(ipNetwork('2001:db8::1')).toBe('2001:db8:0:0');
    expect(ipNetwork('::1')).toBe('0:0:0:0');
  });

  it('não deixa o endereço aparecer no resumo e muda com o segredo', () => {
    const key = ipKey('203.0.113.7', 'um segredo');
    expect(key).toMatch(/^[\w-]{22}$/);
    expect(key).not.toBe(ipKey('203.0.113.7', 'outro segredo'));
  });

  it('só aceita código de visitante no formato que o servidor cria', () => {
    expect(isVisitorId(newVisitorId())).toBe(true);
    for (const value of [undefined, '', 'curto', '../../../../../etc/passwd', ['a'.repeat(24)], 'a'.repeat(25)]) {
      expect(isVisitorId(value)).toBe(false);
    }
  });

  it('vira o mês no horário de Brasília', () => {
    expect(currentMonth(new Date('2026-12-01T02:59:00Z'))).toBe('2026-11');
    expect(currentMonth(new Date('2026-12-01T03:00:00Z'))).toBe('2026-12');
  });
});
