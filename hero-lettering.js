(() => {
  const title = document.querySelector('[data-hero-name]');
  if (!title) return;

  const canvas = title.querySelector('canvas');
  const outline = title.querySelector('svg');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl?.getContextAttributes()?.alpha) return;

  const { x: viewX, y: viewY, width, height } = outline.viewBox.baseVal;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pen = document.createElement('canvas').getContext('2d');

  // The signed distance to the original outline controls both the round profile
  // and its normals. The front and back meet at the expanded outline.
  function buildMesh(path, rowY) {
    const step = 1.65;
    const bounds = path.getBBox();
    const center = [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2];
    const cols = Math.ceil((bounds.width + 18) / step);
    const rows = Math.ceil((bounds.height + 18) / step);
    const left = bounds.x - 9;
    const top = bounds.y - 9;
    const shape = new Path2D(path.getAttribute('d'));
    const reach = 32;
    const nearest = new Float32Array(cols * rows).fill(reach * reach);
    const contour = document.createElementNS('http://www.w3.org/2000/svg', 'path');

    // Sample each contour separately so counters never get joined to the outer edge.
    for (const segment of path.getAttribute('d').match(/M[^M]+/g)) {
      contour.setAttribute('d', segment);
      const length = contour.getTotalLength();
      const samples = Math.ceil(length / 1.4);
      let from = contour.getPointAtLength(0);
      for (let i = 1; i <= samples; i++) {
        const to = contour.getPointAtLength(i * length / samples);
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const squaredLength = dx * dx + dy * dy || 1;
        const xStart = Math.max(0, Math.floor((Math.min(from.x, to.x) - left - reach) / step));
        const yStart = Math.max(0, Math.floor((Math.min(from.y, to.y) - top - reach) / step));
        const xEnd = Math.min(cols - 1, Math.ceil((Math.max(from.x, to.x) - left + reach) / step));
        const yEnd = Math.min(rows - 1, Math.ceil((Math.max(from.y, to.y) - top + reach) / step));
        for (let y = yStart; y <= yEnd; y++) {
          const py = top + y * step - from.y;
          for (let x = xStart; x <= xEnd; x++) {
            const px = left + x * step - from.x;
            const fraction = Math.max(0, Math.min(1, (px * dx + py * dy) / squaredLength));
            const ex = px - fraction * dx;
            const ey = py - fraction * dy;
            const index = y * cols + x;
            nearest[index] = Math.min(nearest[index], ex * ex + ey * ey);
          }
        }
        from = to;
      }
    }

    const signedDistance = Float32Array.from(nearest, (distance, i) => {
      const x = left + (i % cols) * step;
      const y = top + Math.floor(i / cols) * step;
      return (pen.isPointInPath(shape, x, y) ? 1 : -1) * Math.sqrt(distance) + 3.3;
    });
    // Soften creases where the distance field meets in the middle of a stroke.
    const field = signedDistance.slice();
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        const i = y * cols + x;
        field[i] = (signedDistance[i] * 4 +
          2 * (signedDistance[i - 1] + signedDistance[i + 1] + signedDistance[i - cols] + signedDistance[i + cols]) +
          signedDistance[i - cols - 1] + signedDistance[i - cols + 1] +
          signedDistance[i + cols - 1] + signedDistance[i + cols + 1]) / 16;
      }
    }
    const vertices = [];
    const surface = (i, x, y) => [
      left + x * step - center[0], top + y * step - center[1], field[i],
      (field[i + 1] - field[i - 1]) / (2 * step),
      (field[i + cols] - field[i - cols]) / (2 * step)
    ];

    function emit(point, side) {
      const [x, y, distance, dx, dy] = point;
      const ease = Math.exp(-Math.max(0, distance) / 10.5);
      const profile = Math.sqrt(1 - ease * ease);
      const depth = 17.5 * profile;
      // This form remains finite at the rim, where the normal points sideways.
      const nx = -17.5 / 10.5 * ease * ease * dx;
      const ny = -17.5 / 10.5 * ease * ease * dy;
      const length = Math.hypot(nx, ny, profile) || 1;
      vertices.push(x, y, depth * side, nx / length, ny / length, side * profile / length);
    }

    function triangle(a, b, c) {
      const points = [a, b, c];
      const clipped = [];
      for (let i = 0; i < 3; i++) {
        const from = points[i];
        const to = points[(i + 1) % 3];
        if (from[2] >= 0) clipped.push(from);
        if ((from[2] >= 0) !== (to[2] >= 0)) {
          const t = from[2] / (from[2] - to[2]);
          const edge = from.map((v, j) => v + (to[j] - v) * t);
          edge[2] = 0;
          clipped.push(edge);
        }
      }
      for (let i = 1; i < clipped.length - 1; i++) {
        for (const side of [1, -1]) {
          emit(clipped[0], side);
          emit(clipped[i], side);
          emit(clipped[i + 1], side);
        }
      }
    }

    for (let y = 1; y < rows - 2; y++) {
      for (let x = 1; x < cols - 2; x++) {
        const i = y * cols + x;
        if (Math.max(field[i], field[i + 1], field[i + cols], field[i + cols + 1]) < 0) continue;
        const a = surface(i, x, y);
        const b = surface(i + 1, x + 1, y);
        const c = surface(i + cols, x, y + 1);
        const d = surface(i + cols + 1, x + 1, y + 1);
        triangle(a, b, c);
        triangle(b, d, c);
      }
    }

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    return {
      center: [center[0] - viewX, center[1] + rowY - viewY],
      buffer, count: vertices.length / 6,
      position: new Float32Array(5), velocity: new Float32Array(5), target: new Float32Array(5)
    };
  }

  function program(vertexSource, fragmentSource) {
    const result = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(result, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(result);
    if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(result));
    return result;
  }

  const geometry = program(`
    attribute vec3 point, normal;
    uniform vec2 center, view, displacement, tilt;
    uniform float depth, shadow;
    varying vec3 direction, materialPoint;
    vec3 rotate(vec3 p) {
      vec2 c = cos(tilt), s = sin(tilt);
      p.yz = mat2(c.x, s.x, -s.x, c.x) * p.yz;
      p.xz = mat2(c.y, -s.y, s.y, c.y) * p.xz;
      return p;
    }
    void main() {
      vec3 p = rotate(point);
      p.z += depth;
      p.xy += center + displacement;
      if (shadow > .5) p.xy += vec2(.19, .25) * max(0., p.z + 23.);
      gl_Position = vec4(p.x / view.x * 2. - 1., 1. - p.y / view.y * 2., -p.z / 120., 1.);
      direction = rotate(normal);
      materialPoint = point;
    }
  `, `
    precision highp float;
    uniform float shadow;
    varying vec3 direction, materialPoint;
    float panel(vec3 ray, vec3 axis, vec2 size) {
      vec3 side = normalize(cross(vec3(0., 1., 0.), axis));
      vec3 up = cross(axis, side);
      vec2 coord = abs(vec2(dot(ray, side), dot(ray, up)));
      vec2 edge = 1. - smoothstep(size * .18, size, coord);
      return edge.x * edge.y * smoothstep(.15, .7, dot(ray, axis));
    }
    void main() {
      if (shadow > .5) { gl_FragColor = vec4(1.); return; }
      vec3 p = materialPoint;
      vec3 grain = vec3(sin(p.x * 1.83 + sin(p.y * 2.3)), sin(p.y * 2.05 - p.x * .9), 0.) * .004;
      vec3 n = normalize(direction + grain);
      vec3 key = normalize(vec3(-.49, -.66, .78));
      vec3 fill = normalize(vec3(.67, -.1, .72));
      vec3 rim = normalize(vec3(.32, .72, .52));
      vec3 r = reflect(vec3(0., 0., -1.), n);
      float diffuse = .44 + .39 * max(dot(n, key), 0.) + .12 * max(dot(n, fill), 0.)
                           + .07 * max(dot(n, rim), 0.);
      float gloss = .29 * panel(r, key, vec2(.68, .43)) + .14 * panel(r, fill, vec2(.34, .68));
      float bounce = .11 * max(n.y, 0.) * (1. - .4 * abs(n.z));
      float fresnel = pow(1. - max(n.z, 0.), 4.);
      vec3 linear = vec3(.95, .79, .62) * diffuse + gloss * vec3(1., .97, .91)
                  + vec3(.45, .11, .045) * bounce + .045 * fresnel;
      linear += .0025 * sin(p.x * 3.2 + p.y * 2.1) * sin(p.y * 3.8);
      gl_FragColor = vec4(pow(clamp(linear, 0., 1.), vec3(1. / 2.2)), 1.);
    }
  `);

  const composite = program(`
    attribute vec2 point;
    varying vec2 uv;
    void main() { uv = point * .5 + .5; gl_Position = vec4(point, 0., 1.); }
  `, `
    precision mediump float;
    uniform sampler2D mask;
    uniform vec2 pixel;
    varying vec2 uv;
    void main() {
      float opacity = 0.;
      for (int x = -2; x <= 2; x++) {
        for (int y = -2; y <= 2; y++) {
          vec2 offset = vec2(float(x), float(y));
          opacity += texture2D(mask, uv + offset * pixel).a * exp(-dot(offset, offset) / 3.);
        }
      }
      // The WebGL canvas uses premultiplied alpha for browser compositing.
      float alpha = opacity * .18 / 8.58;
      gl_FragColor = vec4(vec3(.16, .075, .045) * alpha, alpha);
    }
  `);

  const uniforms = Object.fromEntries(
    ['center', 'view', 'displacement', 'tilt', 'depth', 'shadow'].map((name) => [name, gl.getUniformLocation(geometry, name)])
  );
  const point = gl.getAttribLocation(geometry, 'point');
  const normal = gl.getAttribLocation(geometry, 'normal');
  const screenPoint = gl.getAttribLocation(composite, 'point');
  const pixel = gl.getUniformLocation(composite, 'pixel');
  const letters = Array.from(outline.querySelectorAll('.entrance-name-line')).flatMap((row) => {
    const transforms = row.transform.baseVal;
    const rowY = transforms.numberOfItems ? transforms.getItem(0).matrix.f : 0;
    return Array.from(row.querySelectorAll('.entrance-letter'), (path) => buildMesh(path, rowY));
  });
  const screen = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, screen);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const texture = gl.createTexture();
  const framebuffer = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.clearColor(0, 0, 0, 0);

  function drawLetters(shadow) {
    gl.useProgram(geometry);
    gl.uniform2f(uniforms.view, width, height);
    gl.uniform1f(uniforms.shadow, shadow);
    gl.enableVertexAttribArray(point);
    gl.enableVertexAttribArray(normal);
    for (const { center, position, buffer, count } of letters) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.vertexAttribPointer(point, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, 24, 12);
      gl.uniform2fv(uniforms.center, center);
      gl.uniform2f(uniforms.displacement, position[0], position[1]);
      gl.uniform2f(uniforms.tilt, position[2], position[3]);
      gl.uniform1f(uniforms.depth, position[4]);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    }
    gl.disableVertexAttribArray(point);
    gl.disableVertexAttribArray(normal);
  }

  function draw() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.disable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawLetters(1);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(composite);
    gl.bindBuffer(gl.ARRAY_BUFFER, screen);
    gl.enableVertexAttribArray(screenPoint);
    gl.vertexAttribPointer(screenPoint, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(pixel, 3.1 / width, 3.1 / height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(screenPoint);

    gl.enable(gl.DEPTH_TEST);
    drawLetters(0);
  }

  function resize() {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const bounds = title.getBoundingClientRect();
    const width = Math.max(1, Math.round(bounds.width * scale));
    const height = Math.max(1, Math.round(bounds.height * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    draw();
  }

  let frame = 0;
  let lastTime = 0;
  let tapTimer;
  function animate(time) {
    const dt = lastTime ? Math.min((time - lastTime) / 1000, 1 / 45) : 1 / 60;
    lastTime = time;
    let moving = false;
    for (const { position, velocity, target } of letters) {
      for (let i = 0; i < position.length; i++) {
        const delta = target[i] - position[i];
        if (Math.abs(delta) < .0001 && Math.abs(velocity[i]) < .0001) {
          position[i] = target[i];
          velocity[i] = 0;
          continue;
        }
        moving = true;
        velocity[i] += (delta * 145 - velocity[i] * 19) * dt;
        position[i] += velocity[i] * dt;
      }
    }
    draw();
    frame = moving ? requestAnimationFrame(animate) : 0;
    if (!moving) lastTime = 0;
  }

  function startMotion() {
    if (!frame) frame = requestAnimationFrame(animate);
  }

  function release() {
    clearTimeout(tapTimer);
    for (const letter of letters) letter.target.fill(0);
    if (!reducedMotion.matches) startMotion();
  }

  function nudge(event) {
    if (reducedMotion.matches) return;
    const box = title.getBoundingClientRect();
    const x = (event.clientX - box.left) * width / box.width;
    const y = (event.clientY - box.top) * height / box.height;
    for (const { center, target } of letters) {
      const dx = center[0] - x;
      const dy = center[1] - y;
      const distance = Math.hypot(dx, dy);
      const weight = Math.max(0, 1 - distance / 155) ** 1.4;
      target.set([dx / 70 * weight * 9, (dy / 70 - .7) * weight * 6,
        dy / 70 * weight * .2, -dx / 70 * weight * .22, weight * 5]);
    }
    startMotion();
  }

  title.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'touch' && event.buttons === 0) {
      clearTimeout(tapTimer);
      nudge(event);
    }
  });
  title.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') release();
  });
  title.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'mouse' || reducedMotion.matches) return;
    clearTimeout(tapTimer);
    nudge(event);
    tapTimer = setTimeout(release, 160);
  });
  title.addEventListener('pointercancel', release);
  reducedMotion.addEventListener('change', () => {
    release();
    if (!reducedMotion.matches) return;
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
    for (const { position, velocity } of letters) {
      position.fill(0);
      velocity.fill(0);
    }
    draw();
  });

  canvas.addEventListener('webglcontextlost', () => {
    title.classList.remove('has-3d-name');
    canvas.hidden = true;
  });
  canvas.hidden = false;
  resize();
  new ResizeObserver(resize).observe(title);
  window.addEventListener('resize', resize, { passive: true });
  title.classList.add('has-3d-name');
})();
