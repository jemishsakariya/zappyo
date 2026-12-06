import { describe, expect, it } from 'vitest';

import { externalScriptHostsOf, HEURISTIC_RULES, scanScriptText } from './script-heuristics.js';

const CONTEXT = { allowedScriptHosts: new Set(['cdn.allowed.example']) };
const OBFUSCATED = Array.from(
  { length: 60 },
  (_, index) => `var _0x${(0x1a2b + index).toString(16)}=1;`,
).join('');

/** For every rule: text it must find, and close-but-honest text it must leave alone. */
const SAMPLES: Record<string, { kind: 'script' | 'html'; matching: string; harmless: string }> = {
  'crypto-miner': {
    kind: 'html',
    matching: '<script src="https://coinhive.com/lib/coinhive.min.js"></script>',
    harmless: '<p>Collect coins to unlock the hive level.</p>',
  },
  'top-navigation': {
    kind: 'script',
    matching: 'if (window.top !== window) { top.location.href = "https://example.com"; }',
    harmless:
      'if (window.top === window.self) { startGame(); } const atTop = top.location === location;',
  },
  'cookie-access': {
    kind: 'script',
    matching: 'const saved = document.cookie.split(";");',
    harmless: 'localStorage.setItem("cookies-collected", String(score));',
  },
  'password-field': {
    kind: 'html',
    matching: '<form><input name="p" type="password"></form>',
    harmless: '<form><input name="name" type="text"></form>',
  },
  obfuscation: {
    kind: 'script',
    matching: 'eval(atob("YWxlcnQoMSk="));',
    harmless: 'const a=1,b=2;function c(d){return d+a+b}',
  },
  'external-script': {
    kind: 'html',
    matching: '<script src="https://evil.example/x.js"></script>',
    harmless:
      '<script src="js/game.js"></script><script src="https://cdn.allowed.example/lib.js"></script>',
  },
};

describe('the script heuristics', () => {
  it('has a matching and a harmless sample for every rule', () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(HEURISTIC_RULES.map((rule) => rule.id).sort());
  });

  it.each(Object.entries(SAMPLES))('%s finds its pattern', (id, sample) => {
    const findings = scanScriptText('x', sample.kind, sample.matching, CONTEXT);
    expect(findings.map((finding) => finding.rule)).toContain(id);
  });

  it.each(Object.entries(SAMPLES))('%s leaves honest code alone', (id, sample) => {
    const findings = scanScriptText('x', sample.kind, sample.harmless, CONTEXT);
    expect(findings.map((finding) => finding.rule)).not.toContain(id);
  });

  it('blocks only crypto-miners; everything else is advisory', () => {
    const blocking = HEURISTIC_RULES.filter((rule) => rule.severity === 'BLOCK').map(
      (rule) => rule.id,
    );
    expect(blocking).toEqual(['crypto-miner']);
  });

  it('finds many obfuscator-style names, but not a few', () => {
    expect(scanScriptText('x', 'script', OBFUSCATED, CONTEXT).map((f) => f.rule)).toContain(
      'obfuscation',
    );
    expect(
      scanScriptText('x', 'script', OBFUSCATED.slice(0, 200), CONTEXT).map((f) => f.rule),
    ).not.toContain('obfuscation');
  });

  it('looks for password fields in HTML only', () => {
    const text = 'const html = `<input type="password">`;';
    expect(scanScriptText('x', 'script', text, CONTEXT)).toEqual([]);
  });

  it('reports the path, rule, severity and message', () => {
    expect(scanScriptText('js/a.js', 'script', 'document.cookie', CONTEXT)).toEqual([
      {
        rule: 'cookie-access',
        severity: 'ADVISORY',
        path: 'js/a.js',
        message: 'Reads or writes cookies.',
      },
    ]);
  });
});

describe('externalScriptHostsOf', () => {
  it('finds script tags, protocol-relative URLs, imports and importScripts', () => {
    const text = [
      '<script async src=//Ads.Example:8443/a.js></script>',
      "import confetti from 'https://esm.example/confetti.js';",
      'importScripts("https://worker.example/w.js");',
      '<script src="./local.js"></script>',
    ].join('\n');
    expect(externalScriptHostsOf(text).sort()).toEqual([
      'ads.example',
      'esm.example',
      'worker.example',
    ]);
  });
});
