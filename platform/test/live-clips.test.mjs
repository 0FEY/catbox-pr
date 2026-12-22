// 直播模板的「提取口播」准备脚本（templates/live/skills/live-clips/scripts/prepare.py）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { python } from '../lib/portable.mjs';

const scripts = path.resolve(import.meta.dirname, '../../templates/live/skills/live-clips/scripts');

// prepare.py 里调外部程序的那一层（sh）换成假的，看它怎么认成败、怎么用上一次的中间文件
test('准备材料：录像声音读不出来、转写没成都停下说原因，不留下空的给下次用；录像变了中间文件重做', { skip: !existsSync(scripts) && '独立导出的 platform 仓库不含外部模板' }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'live-clips-'));
  await writeFile(path.join(dir, 'a.mp4'), 'x'); await writeFile(path.join(dir, 'model.bin'), 'm');
  const code = `
import json, os, sys, types
sys.path.insert(0, sys.argv[1]); d = sys.argv[2]
import prepare as P
os.environ['CUPCAT_WHISPER_MODEL'] = os.path.join(d, 'model.bin')
live = {'start': 0, 'end': 20000, 'recordDir': d, 'recordings': [{'name': 'a.mp4', 'start': 0}]}
state = {'ff': 1, 'wh': 1}
def sh(*a, **k):
    if a[0] == 'ffmpeg': return types.SimpleNamespace(returncode=state['ff'], stdout=b'' if state['ff'] else b'\\x01\\x00' * 16000)
    if a[0] == 'ffprobe': return types.SimpleNamespace(returncode=0, stdout='20')
    if not state['wh']: open(a[a.index('-of') + 1] + '.json', 'w', encoding='utf-8').write(json.dumps({'transcription': []}))
    return types.SimpleNamespace(returncode=state['wh'], stdout='')
P.sh = sh
wav, base = os.path.join(d, 'audio.wav'), os.path.join(d, 'transcript')
def why(f):
    try: f()
    except SystemExit as e: return str(e)
    return ''
out = [why(lambda: P.build_audio(live, wav)), os.path.exists(wav)]
state['ff'] = 0
spans, bad = P.build_audio(live, wav)
out += [len(spans), bad, why(lambda: P.transcribe(wav, base)), os.path.exists(base + '.json')]
state['wh'] = 0
out += [P.transcribe(wav, base), os.path.exists(base + '.json')]
mark = P.fingerprint(live); open(os.path.join(d, 'made-from.json'), 'w', encoding='utf-8').write(mark)
P.fresh_cache(d, P.fingerprint(live)); out.append(os.path.exists(base + '.json'))
live['recordings'].append({'name': 'b.mp4', 'start': 5000})
P.fresh_cache(d, P.fingerprint(live)); out.append(os.path.exists(base + '.json'))
print(json.dumps(out))
`;
  try {
    const [bin, ...pre] = python(), r = spawnSync(bin, [...pre, '-B', '-c', code, scripts, dir], { encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.match(out[0], /一段都没读出来/);
    assert.match(out[4], /没转写成/);
    assert.deepEqual([out[1], out[2], out[3], ...out.slice(5)], [false, 1, [], false, [], true, true, false]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
