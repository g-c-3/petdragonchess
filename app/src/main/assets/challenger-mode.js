// Mode choice on the New Game card of both pages (DECISIONS.md 52). Switching leaves the game in progress.
(() => {
  const here = location.pathname.endsWith('challenger.html') ? 'challenger.html' : 'index.html';
  const side = document.getElementById('setup-btn-white')?.closest('.setup-step');
  if (!side) return;
  const step = document.createElement('div');
  step.className = 'setup-step';
  step.innerHTML = '<div class="setup-step-label">Mode</div><div style="display:flex;gap:.5rem"></div>';
  for (const [page, name] of [['index.html', 'Pet Dragon'], ['challenger.html', 'Challenger']]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name;
    b.setAttribute('aria-pressed', String(page === here));
    b.style.cssText = 'flex:1;padding:.6rem;border-radius:10px;font:inherit;font-weight:700;color:inherit;'
      + (page === here ? 'border:2px solid #f5a623;background:rgba(245,166,35,.16)'
        : 'border:2px solid transparent;background:rgba(255,255,255,.06)');
    if (page !== here) b.onclick = () => location.replace(page);
    step.lastChild.appendChild(b);
  }
  side.before(step);
})();
