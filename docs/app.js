/* oh-my-cli GitHub Pages: the language switch, copy buttons and the live star count.
   The hover layer, nav sheet, action bar and the marquee are the design system's; nothing here repeats them. */
(() => {
  const ZH_TITLE = 'oh-my-cli：本地 Coding CLI 的模型配置工具';
  const EN_TITLE = 'oh-my-cli: model configuration for local coding CLIs';
  const ZH_DESC = '一个 TUI 和一个 CLI，把 models.dev 或手动填写的模型写入 GitHub Copilot CLI、Qwen Code、Codex、Kimi Code、Pi、Step Code 与 Claude Code 的原生配置。';
  const EN_DESC = 'One TUI and CLI that writes models from models.dev or your own endpoint into the native config of GitHub Copilot CLI, Qwen Code, Codex, Kimi Code, Pi, Step Code and Claude Code.';

  const toggle = document.querySelector('[data-lang-toggle]');
  const starNote = document.querySelector('[data-star-note]');
  let lang = 'zh';
  let stars = null;

  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl === 'en') lang = 'en';

  function setMeta(sel, value) {
    const el = document.querySelector(sel);
    if (el) el.setAttribute('content', value);
  }

  function starLine() {
    if (!starNote) return;
    if (!stars || stars < 1) { starNote.hidden = true; return; }
    const n = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'zh-CN').format(stars);
    starNote.textContent = lang === 'en'
      ? `${n} ${stars === 1 ? 'star' : 'stars'} on GitHub so far.`
      : `GitHub 上已有 ${n} 个 Star。`;
    starNote.hidden = false;
  }

  function applyLang(next, persist = true) {
    lang = next === 'en' ? 'en' : 'zh';
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';

    document.querySelectorAll('[data-en]').forEach((el) => {
      if (el.dataset.zh == null) el.dataset.zh = el.innerHTML;
      el.innerHTML = lang === 'en' ? el.dataset.en : el.dataset.zh;
    });
    document.querySelectorAll('[data-en-aria]').forEach((el) => {
      if (el.dataset.zhAria == null) el.dataset.zhAria = el.getAttribute('aria-label') || '';
      el.setAttribute('aria-label', lang === 'en' ? el.dataset.enAria : el.dataset.zhAria);
    });

    document.title = lang === 'en' ? EN_TITLE : ZH_TITLE;
    setMeta('meta[name="description"]', lang === 'en' ? EN_DESC : ZH_DESC);
    setMeta('meta[property="og:title"]', lang === 'en' ? EN_TITLE : ZH_TITLE);
    setMeta('meta[property="og:description"]', lang === 'en' ? EN_DESC : ZH_DESC);

    if (toggle) {
      toggle.textContent = lang === 'en' ? '中文' : 'EN';
      toggle.setAttribute('aria-label', lang === 'en' ? '切换到中文' : 'Switch to English');
    }
    starLine();

    if (persist) {
      const url = new URL(location.href);
      if (lang === 'en') url.searchParams.set('lang', 'en');
      else url.searchParams.delete('lang');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  }

  if (toggle) {
    toggle.addEventListener('click', () => applyLang(lang === 'en' ? 'zh' : 'en'));
  }
  applyLang(lang, false);

  /* copy the installer command */
  document.querySelectorAll('[data-copy]').forEach((button) => {
    button.addEventListener('click', async () => {
      const text = button.dataset.copy || '';
      const status = button.closest('.omc-cmd')?.querySelector('.omc-copied');
      let ok = false;
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        const field = document.createElement('textarea');
        field.value = text;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        try { ok = document.execCommand('copy'); } catch { ok = false; }
        field.remove();
      }
      if (!status) return;
      status.textContent = ok
        ? (lang === 'en' ? 'Copied to the clipboard.' : '已复制到剪贴板。')
        : (lang === 'en' ? 'Select the command and copy it.' : '请手动选择命令复制。');
      window.setTimeout(() => { status.textContent = ''; }, 2600);
    });
  });

  /* the repo's real star count; hidden when the API is unreachable or the count is zero */
  fetch('https://api.github.com/repos/wosledon/oh-my-cli', {
    headers: { Accept: 'application/vnd.github+json' },
  })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (data && Number.isFinite(data.stargazers_count)) {
        stars = data.stargazers_count;
        starLine();
      }
    })
    .catch(() => { /* offline or rate-limited: the line stays hidden */ });
})();