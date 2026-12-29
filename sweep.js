'use strict';

// A swipe is a line segment, not a set of individual taps. This catches items
// even when the browser delivers pointer events far apart during a fast sweep.
function distanceToStroke(point, start, end) {
  const dx = end.x - start.x, dy = end.y - start.y;
  const t = ((point.x-start.x)*dx + (point.y-start.y)*dy) / (dx*dx + dy*dy || 1);
  const u = Math.max(0, Math.min(1, t));
  return Math.hypot(start.x + u*dx - point.x, start.y + u*dy - point.y);
}

const sweepGame = (() => {
  const field = $('playfield');
  const pips = $('meter').querySelector('.pips');
  const slow = matchMedia('(prefers-reduced-motion: reduce)');
  // Two slightly staggered arcs, kept low enough for one-handed use.
  const layout = [[15,45],[38,45],[64,44],[85,52],[19,65],[43,60],[68,68],[40,76]];
  let pointer, previous, dragging, onClear, credited, lastTrail, entered;
  const active = new Set();

  function reset() {
    if (pointer != null && field.hasPointerCapture(pointer)) field.releasePointerCapture(pointer);
    pointer = previous = onClear = null;
    active.clear();
    field.replaceChildren();
    pips.replaceChildren();
  }

  function start(index, origin, complete) {
    reset();
    credited = 0;
    entered = performance.now();
    onClear = complete;
    $('collected').textContent = '0';
    $('pickup-label').textContent = '收集' + items[index][0];
    $('swipe-instruction').textContent = matchMedia('(pointer:coarse)').matches
      ? '用大拇指滑過，收集所有小圖' : '按住滑鼠拖曳，收集所有小圖';
    const bounds = field.getBoundingClientRect();
    layout.forEach(([x,y],i) => {
      const token = document.createElement('span');
      const image = new Image();
      image.src = icons[index].querySelector('.ghost').src;
      image.alt = '';
      image.draggable = false;
      token.className = 'pickup';
      token.style.left = x + '%';
      token.style.top = y + '%';
      token.style.setProperty('--phase', -i*.31+'s');
      token.style.setProperty('--lean', [-11,8,-4,11,7,-9,8,-6][i]+'deg');
      token.append(image);
      field.append(token);
      active.add(token);
      pips.append(document.createElement('i'));
      if (slow.matches) return;
      const dx = origin.x - bounds.left - bounds.width*x/100;
      const dy = origin.y - bounds.top - bounds.height*y/100;
      // Start on the detected illustration. Each copy launches and lands at
      // a slightly different time, then continues bobbing until picked up.
      const lift = Math.min(145, bounds.height*(.13+.013*(i%3)));
      const spin = i%2 ? 48 : -48;
      token.animate([
        {transform:`translate(${dx}px,${dy}px) rotate(${spin}deg) scale(.1)`,opacity:0,easing:'ease-out'},
        {transform:`translate(${dx*.45}px,${dy*.58-lift}px) rotate(${spin/2}deg) scale(1.08)`,opacity:1,offset:.45,easing:'ease-in'},
        {transform:'translateY(0)',opacity:1,offset:.83,easing:'ease-out'},
        {transform:'translateY(-8px)',offset:.91,easing:'ease-in'},
        {transform:'translateY(0)'}
      ],{duration:625+32*(i%3),delay:i*34,fill:'backwards'});
    });
    field.focus({preventScroll:true});
  }

  function shine(x,y,burst) {
    if (slow.matches) return;
    const bounds = field.getBoundingClientRect();
    for (let i=0;i<(burst ? 7 : 1);i++) {
      const spark = document.createElement('i');
      spark.className = 'pickup-light';
      spark.style.left = x-bounds.left+'px';
      spark.style.top = y-bounds.top+'px';
      field.append(spark);
      const angle = (i*2*Math.PI)/7;
      const r = burst ? 30+Math.random()*40 : 8;
      spark.animate([
        {transform:'scale(.35)',opacity:1},
        {transform:`translate(${Math.cos(angle)*r*.5}px,${Math.sin(angle)*r*.5}px) scale(1)`,opacity:1,offset:.3},
        {transform:`translate(${Math.cos(angle)*r}px,${Math.sin(angle)*r}px) scale(.05) rotate(90deg)`,opacity:0}
      ],{duration:burst?390:200,easing:'ease-out'}).onfinish = () => spark.remove();
    }
  }

  function take(token, center, end) {
    if (!active.delete(token)) return;
    pips.children[credited].classList.add('lit');
    $('collected').textContent = ++credited;
    token.classList.replace('pickup','taken');
    const final = !active.size;
    const dx = end.x-center.x, dy = end.y-center.y;
    const image = token.firstElementChild;
    shine(center.x,center.y,true);
    const animation = image.animate(slow.matches ? [{opacity:1},{opacity:0}] : [
      {transform:'scale(1)',opacity:1},
      {transform:'scale(1.16)',offset:.16,opacity:1},
      {transform:`translate(${dx}px,${dy}px) rotate(45deg) scale(.04)`,opacity:0}
    ],{duration:slow.matches?70:230,easing:'ease-in'});
    const callback = onClear;
    animation.onfinish = () => {
      token.remove();
      if (final && callback && callback === onClear) {
        reset();
        callback();
      }
    };
  }

  function centerOf(token) {
    const r = token.getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2,r:r.width/2};
  }
  function stroke(end) {
    if (!previous || !active.size) return;
    if (!dragging && Math.hypot(end.x-previous.x,end.y-previous.y) < 5) return;
    dragging = true;
    // Do not sweep the entire pile while it is still at the launch point.
    if (slow.matches || performance.now()-entered > 300) {
      for (const token of active) {
        const center = centerOf(token);
        if (distanceToStroke(center,previous,end) < center.r + 17) take(token,center,end);
      }
      if (performance.now()-lastTrail > 28) {
        shine(end.x,end.y,false);
        lastTrail = performance.now();
      }
    }
    previous = end;
  }
  field.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || !active.size) return;
    pointer = e.pointerId;
    previous = {x:e.clientX,y:e.clientY};
    dragging = false;
    lastTrail = 0;
    field.setPointerCapture(pointer);
  });
  field.addEventListener('pointermove', e => {
    if (e.pointerId === pointer) stroke({x:e.clientX,y:e.clientY});
  });
  field.addEventListener('pointerup', e => {
    if (e.pointerId === pointer) stroke({x:e.clientX,y:e.clientY});
  });
  field.addEventListener('lostpointercapture', e => {
    if (pointer === e.pointerId) previous = pointer = null;
  });
  field.addEventListener('keydown', e => {
    if (!active.size || e.repeat || ![' ','Enter'].includes(e.key)) return;
    e.preventDefault();
    const token = active.values().next().value;
    const center = centerOf(token);
    take(token,center,center);
  });
  return {start,reset};
})();
