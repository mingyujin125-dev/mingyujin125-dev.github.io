/* 실사 영상 스크롤 재생기
   - 이미지는 화면을 그리는 흐름과 따로, 보이는 위치 앞뒤만 미리 풀어 둔다(멈춤 방지).
   - 가벼운 미리보기를 먼저 받아 두어, 빠르게 넘겨도 항상 그릴 화면이 있다.
   - 이웃한 두 프레임을 섞어 그려 움직임이 이어진다. */
(function () {
  const film = document.getElementById('film'), stage = film.querySelector('.stage'), cv = stage.querySelector('canvas'), caps = [...stage.querySelectorAll('.cap')], hint = stage.querySelector('.hint');
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, small = innerWidth < innerHeight && innerWidth < 900, kind = small ? 'm' : 'd', N = window.SCENES.length;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = x => { x = clamp(x); return x * x * (3 - 2 * x); }, lerp = (a, b, t) => a + (b - a) * t;
  film.style.height = N * 220 + 60 + 'vh';
  let top = 0, span = 1, W = 1, H = 1;
  const measure = () => { W = stage.clientWidth; H = stage.clientHeight; top = film.getBoundingClientRect().top + scrollY; span = film.offsetHeight - H; };
  measure(); addEventListener('resize', measure); addEventListener('load', measure);
  const target = () => clamp((scrollY - top) / span) * N;
  let pos = target(), shown = [];
  function captions(p) {
    if (window.onFilm) window.onFilm(p);
    caps.forEach((c, i) => {
      const t = p - i, a = i ? ease((t - .08) / .16) : 1, z = i === N - 1 ? 0 : ease((t - .64) / .14), o = Math.round(a * (1 - z) * 200) / 200, y = Math.round(((1 - a) * 50 - z * 50) * 10) / 10, key = o + '|' + y;
      if (shown[i] === key) return; shown[i] = key; c.style.opacity = o; c.style.visibility = o < .01 ? 'hidden' : 'visible'; c.style.transform = 'translate3d(0,' + y + 'px,0)';
    });
    const h = p > .17 ? 0 : 1 - ease(p * 6); if (shown.h !== h) hint.style.opacity = shown.h = h;
  }
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
  if (!gl || !window.createImageBitmap) { cv.remove(); const f = () => { captions(target()); requestAnimationFrame(f); }; return f(); }

  /* ---------- 장면 자료 ---------- */
  const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v)); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([12, 9, 7, 255])); return { t, im: null, w: 0, h: 0, used: 0 }; };
  const S = window.SCENES.map(s => ({ ...s, n: 0, src: [], bm: new Map(), busy: new Set(), lite: [], k: 0, slots: [tex(), tex()], ar: 0 }));
  const find = n => S.find(s => s.clip === n);
  const decode = b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++)u[i] = s.charCodeAt(i); return createImageBitmap(new Blob([u], { type: 'image/webp' })); };
  window.FRAMES = (n, total, from, step, list) => { const s = find(n); s.n = total; list.forEach((b, i) => s.src[from + i * step] = b); };
  window.LITE = async (n, total, list) => { const s = find(n); s.n = total; for (let i = 0; i < list.length; i++) try { const b = await decode(list[i]); s.lite.push([list.length > 1 ? i / (list.length - 1) * (total - 1) : 0, b]); } catch (e) { } };
  const load = f => new Promise(r => { const e = document.createElement('script'); e.async = true; e.src = 'media/' + f + '.js'; e.onload = e.onerror = r; document.head.append(e); });
  (async () => {
    await load('lite-' + kind);
    // 지금 보고 있는 장면부터 받는다. 짝수 장을 모두 받은 뒤 홀수 장으로 촘촘하게 채운다.
    for (const half of [0, 1]) {
      const left = S.filter(s => !(half && s.still));
      const next = async () => { while (left.length) { const p = pos; left.sort((a, b) => Math.abs(S.indexOf(a) + .4 - p) - Math.abs(S.indexOf(b) + .4 - p)); await load(left.shift().clip + '-' + kind + half); } };
      await Promise.all([next(), next()]);
    }
  })();
  const LIMIT = small ? 3 : 4, AHEAD = small ? 9 : 12, BACK = 4; let jobs = 0;
  function schedule(cur, dir) {
    const want = [];
    S.forEach((s, i) => {
      const keep = new Set(), d = i - cur, add = (k, pr) => { if (k < 0 || k >= s.n) return; keep.add(k); if (s.src[k] && !s.bm.has(k) && !s.busy.has(k)) want.push([pr, s, k]); };
      if (s.n && Math.abs(d) <= 1) {
        const k = Math.round(s.k * (s.n - 1));
        if (!d || s.live) { for (let j = 0; j <= AHEAD; j++)add(k + dir * j, j); for (let j = 1; j <= BACK; j++)add(k - dir * j, j + 5); }
        else { const e = d > 0 ? 0 : s.n - 1; for (let j = 0; j < 5; j++)add(e + (d > 0 ? j : -j), 20 + j); }
      }
      s.bm.forEach((b, k) => { if (!keep.has(k)) { s.bm.delete(k); b.close(); } });
      s.keep = keep;
    });
    want.sort((a, b) => a[0] - b[0]);
    while (jobs < LIMIT && want.length) { const [, s, k] = want.shift(); jobs++; s.busy.add(k); decode(s.src[k]).then(b => { s.keep.has(k) ? s.bm.set(k, b) : b.close(); }, () => { s.src[k] = null; }).finally(() => { jobs--; s.busy.delete(k); }); }
  }
  let stamp = 0;
  const has = (s, im) => s.slots.find(x => x.im === im);
  function put(s, im, other) {
    let x = has(s, im); if (!x) {
      x = s.slots.find(q => q.im !== other || !other); if (!other) x = s.slots[0].used < s.slots[1].used ? s.slots[0] : s.slots[1];
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, x.t);
      if (x.w === im.width && x.h === im.height) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, im); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      x.im = im; x.w = im.width; x.h = im.height;
    } x.used = ++stamp; return x;
  }
  /* 원하는 위치에 가장 가까운, 이미 풀려 있는 화면을 고른다. 없으면 직전 화면을 유지한다. */
  let soft = 0; // 움직일 때만 이웃 장면을 섞고, 멈추면 또렷한 한 장으로 돌아온다
  function pick(s, fast) {
    const f = s.k * (s.n - 1), a = Math.floor(f), A = s.bm.get(a), B = s.bm.get(Math.min(a + 1, s.n - 1));
    if (A && B && !fast) { const x = put(s, A, B), y = put(s, B, A); const e = ease((f - a - .15) / .7); return [x, y, A === B ? 0 : lerp(Math.round(e), e, soft)]; }
    let best = null, bd = 1e9; s.bm.forEach((b, k) => { const d = Math.abs(k - f); if (d < bd) { bd = d; best = b; } }); s.lite.forEach(([k, b]) => { const d = Math.abs(k - f) + 1.5; if (d < bd) { bd = d; best = b; } });
    const x = best ? put(s, best) : s.slots[0].used > s.slots[1].used ? s.slots[0] : s.slots[1]; return [x, x, 0];
  }

  /* ---------- 셰이더 ---------- */
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; }, P = gl.createProgram();
  gl.attachShader(P, sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0.,1.);}'));
  gl.attachShader(P, sh(gl.FRAGMENT_SHADER, `precision highp float;varying vec2 u;uniform sampler2D a0,a1,b0,b1,nz;uniform vec4 sa,sb;uniform float fa,fb,m,time,asp;
  float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  vec2 uv(vec4 s,vec2 p){vec2 q=(p-.5)*s.xy+s.zw;return vec2(q.x,1.-q.y);}
  vec3 A(vec2 p){vec2 q=uv(sa,p);return mix(texture2D(a0,q).rgb,texture2D(a1,q).rgb,fa);}vec3 B(vec2 p){vec2 q=uv(sb,p);return mix(texture2D(b0,q).rgb,texture2D(b1,q).rgb,fb);}
  void main(){vec3 c;if(m<=.001)c=A(u);else{vec4 z=texture2D(nz,asp>1.?vec2(u.x,(u.y-.5)/asp+.5):vec2((u.x-.5)*asp+.5,u.y));float n=z.b*.8+length((u-.5)*vec2(asp,1.))*.3;float e=n-(m*1.35-.12);float w=smoothstep(.07,-.07,e),k=exp(-e*e*55.);
  vec2 d=(z.rg-.5)*k*.2;c=vec3(0.);if(w<1.)c+=(1.-w)*vec3(A(u+d*1.1).r,A(u+d).g,A(u+d*.9).b);if(w>0.)c+=w*vec3(B(u-d*1.1).r,B(u-d).g,B(u-d*.9).b);c*=1.+k*.12;}
  vec2 v=u-.5;c*=1.-dot(v,v)*.5;c+=(h(u*vec2(917.,613.)+fract(time))-.5)*.028;gl_FragColor=vec4(c,1.);}`));
  gl.bindAttribLocation(P, 0, 'p'); gl.linkProgram(P); gl.useProgram(P); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = {}; ['a0', 'a1', 'b0', 'b1', 'nz', 'sa', 'sb', 'fa', 'fb', 'm', 'time', 'asp'].forEach(n => U[n] = gl.getUniformLocation(P, n)); ['a0', 'a1', 'b0', 'b1', 'nz'].forEach((n, i) => gl.uniform1i(U[n], i));
  { // 전환 무늬는 한 번만 계산해 그림으로 저장한다
    const Q = 160, G = 34, g = Float32Array.from({ length: G * G }, () => Math.random()), ns = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, e = y - j; f = f * f * (3 - 2 * f); e = e * e * (3 - 2 * e); const v = (a, b) => g[(b % G) * G + a % G]; return lerp(lerp(v(i, j), v(i + 1, j), f), lerp(v(i, j + 1), v(i + 1, j + 1), f), e); };
    const F = new Float32Array(Q * Q), D = new Uint8Array(Q * Q * 4); for (let y = 0; y < Q; y++)for (let x = 0; x < Q; x++) { let s = 0, a = .5, k = 4; for (let o = 0; o < 4; o++) { s += a * ns(x / Q * k + o * 7, y / Q * k + o * 5); k *= 2; a *= .5; } F[y * Q + x] = s; }
    const at = (x, y) => F[clamp(y, 0, Q - 1) * Q + clamp(x, 0, Q - 1)]; for (let y = 0; y < Q; y++)for (let x = 0; x < Q; x++) { const i = (y * Q + x) * 4; D[i] = clamp(.5 + (at(x + 3, y) - at(x - 3, y)) * 1.6) * 255; D[i + 1] = clamp(.5 + (at(x, y + 3) - at(x, y - 3)) * 1.6) * 255; D[i + 2] = clamp(F[y * Q + x]) * 255; D[i + 3] = 255; }
    const t = tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, Q, Q, 0, gl.RGBA, gl.UNSIGNED_BYTE, D); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, t.t);
  }

  /* ---------- 그리기 ---------- */
  let w = 0, h = 0, q = 1, slow = 0, last = performance.now(), dir = 1, ready = false; const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  if (!calm) addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse.tx = e.clientX / innerWidth - .5; mouse.ty = e.clientY / innerHeight - .5; } }, { passive: true });
  function shoot(s, t, b, fast, sec) {
    s.k = clamp(t); const [x, y, f] = s.n ? pick(s, fast) : [s.slots[0], s.slots[1], 0];
    gl.activeTexture(gl.TEXTURE0 + b * 2); gl.bindTexture(gl.TEXTURE_2D, x.t); gl.activeTexture(gl.TEXTURE1 + b * 2); gl.bindTexture(gl.TEXTURE_2D, y.t); gl.uniform1f(b ? U.fb : U.fa, f); if (x.w) s.ar = x.w / x.h;
    const A = W / H, ar = s.ar || 1.7, e = ease(t), v = (small && s.pushM) || s.push || { from: [.5, .5, .97], to: [.5, .5, .92] }, z = lerp(v.from[2], v.to[2], s.still ? t * .5 + e * .5 : e) * (calm ? 1 : .985 + Math.sin(sec * .42) * .014);
    const sx = (A > ar ? 1 : A / ar) * z, sy = (A > ar ? ar / A : 1) * z, sway = calm ? 0 : Math.sin(sec * .31) * .005, c = (k, sz, m) => clamp((k ? 1 - lerp(v.from[1], v.to[1], e) : lerp(v.from[0], v.to[0], e)) + m, sz / 2, 1 - sz / 2);
    gl.uniform4f(b ? U.sb : U.sa, sx, sy, c(0, sx, mouse.x * .018 + sway), c(1, sy, -mouse.y * .018));
    return !!x.w;
  }
  /* 그래픽 장치가 끊기거나 검게 나오면 일반 그리기로 바꿔 계속 보여 준다 */
  let flat = null, seen = 0;
  function useFlat() { if (flat) return; const c = document.createElement('canvas'); cv.replaceWith(c); flat = c.getContext('2d'); stage.classList.add('on'); }
  function blank() { if (gl.isContextLost()) return true; const a = new Uint8Array(4); for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) { gl.readPixels(w * i / 6 | 0, h * j / 6 | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a); if (a[0] + a[1] + a[2] > 24) return false; } return true; }
  function paint(s, alpha) {
    const f = s.k * (s.n - 1); let best = null, bd = 1e9; s.bm.forEach((b, k) => { const d = Math.abs(k - f); if (d < bd) { bd = d; best = b; } }); s.lite.forEach(([k, b]) => { const d = Math.abs(k - f) + 1.5; if (d < bd) { bd = d; best = b; } });
    if (!best) return; const c = flat.canvas, z = Math.max(c.width / best.width, c.height / best.height) * 1.05, bw = best.width * z, bh = best.height * z; flat.globalAlpha = alpha; flat.drawImage(best, (c.width - bw) / 2, (c.height - bh) / 2, bw, bh);
  }
  const X = .22, loc = u => (u + X) / (1 + X);
  function draw(now) {
    const dt = Math.min(.05, (now - last) / 1000), gap = now - last; last = now; if (!film.offsetHeight) return; if (scrollY > top + span + H) { captions(N); return; }
    const g = target(), old = pos; pos = calm ? g : lerp(pos, g, 1 - Math.exp(-dt * 7.5)); if (Math.abs(g - pos) < .0002) pos = g; const v = pos - old; if (Math.abs(v) > .0003) dir = v > 0 ? 1 : -1;
    soft = lerp(soft, clamp(Math.abs(v) / dt * 9 - .15), 1 - Math.exp(-dt * 10));
    mouse.x = lerp(mouse.x, mouse.tx, 1 - Math.exp(-dt * 3)); mouse.y = lerp(mouse.y, mouse.ty, 1 - Math.exp(-dt * 3)); captions(pos);
    // 기기가 버거워하면 해상도를 한 단계씩만 낮춘다
    if (ready && gap < 200) { slow = lerp(slow, gap, .03); if (slow > 26 && q > .7) { q = Math.max(.7, q - .15); slow = 16; } }
    const d = Math.min(devicePixelRatio || 1, 2, 2400 / Math.max(W, H)) * q, nw = Math.round(W * d), nh = Math.round(H * d); if (nw !== w || nh !== h) { w = cv.width = nw; h = cv.height = nh; gl.viewport(0, 0, w, h); }
    const p = Math.min(pos, N - .0001), i = Math.floor(p), t = p - i, x = i < N - 1 ? clamp((t - 1 + X) / X) : 0, fast = Math.abs(v) * 120 > 2.2, sec = now / 1000; S.forEach((s, j) => s.live = j === i || (x > 0 && j === i + 1));
    gl.uniform1f(U.time, calm ? 0 : sec % 60); gl.uniform1f(U.asp, w / h); gl.uniform1f(U.m, ease(x)); const ok = shoot(S[i], i ? loc(t) : t, 0, fast, sec); if (x > 0) shoot(S[i + 1], loc(t - 1), 1, fast, sec);
    gl.drawArrays(gl.TRIANGLES, 0, 3); if (ok && !ready) { ready = true; stage.classList.add('on'); }
    if (ok && !flat && (seen === 0 || seen === 90) && blank()) useFlat(); if (ok) seen++;
    if (flat) { const c = flat.canvas, r = Math.min(devicePixelRatio || 1, 1.5), cw = Math.round(W * r), ch = Math.round(H * r); if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; } paint(S[i], 1); if (x > 0) paint(S[i + 1], ease(x)); }
    schedule(i, dir);
    // 큰 사진은 보이기 전에 미리 그래픽 메모리에 올려 둔다
    if (!v) { const s = S[i + 1]; if (s && s.still && !s.live && s.bm.get(0) && !has(s, s.bm.get(0))) put(s, s.bm.get(0)); }
    window.__film = { pos, k: S[i].k, bm: S.map(s => s.bm.size), lite: S.map(s => s.lite.length), src: S.map(s => s.src.filter(Boolean).length), q };
  }
  cv.addEventListener('webglcontextlost', e => { useFlat(); });
  (function loop(n) { requestAnimationFrame(loop); if (n) draw(n); })();
})();
