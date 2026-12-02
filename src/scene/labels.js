// Name / temperature / countdown labels: canvas-textured sprites that always face the screen.
import * as THREE from 'three';

export function labelSprite(lines) {
  const canvas = document.createElement('canvas');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.renderOrder = 10;

  function setLines(next) {
    const rows = next.filter(Boolean);
    const rowH = 56;
    canvas.width = 512;
    canvas.height = Math.max(1, rows.length) * rowH + 24;
    const g = canvas.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,0.88)';
    g.beginPath();
    g.roundRect(4, 4, canvas.width - 8, canvas.height - 8, 22);
    g.fill();
    g.fillStyle = '#26323b';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    rows.forEach((text, i) => {
      g.font = `${i === 0 ? 600 : 400} ${i === 0 ? 34 : 28}px system-ui, sans-serif`;
      g.fillText(text, canvas.width / 2, 12 + rowH * (i + 0.5), canvas.width - 40);
    });
    texture.needsUpdate = true;
    sprite.scale.set(1.5, (1.5 * canvas.height) / canvas.width, 1);
  }
  setLines(lines);
  return { sprite, setLines };
}
