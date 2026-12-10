const translations = {
  en: {
    skip: 'Skip to content', brand: 'oh-my-cli', navProduct: 'Product', navClis: 'CLIs', navInstall: 'Install', navFaq: 'FAQ',
    menuModels: 'Models', menuCatalog: 'models.dev catalog', menuCatalogSub: 'Providers and models', menuMulti: 'Multi-model setup', menuMultiSub: 'Apply a set at once',
    menuControl: 'Control', menuKeys: 'Keyboard and mouse', menuKeysSub: 'Built for terminals', menuInstall: 'Installation', menuInstallSub: 'Binaries and npm',
    menuCardTitle: 'Search once, configure anywhere', menuCardSub: 'One catalog, seven CLIs', download: 'Download omc', viewSource: 'View source',
    heroH1: 'Model configuration CLI for coding teams',
    heroLead: 'oh-my-cli adds models from models.dev or manual endpoints to Copilot, Codex, Kimi, Pi, Step and Claude Code. Pick a provider, set the key, review the config.',
    heroProof: '7 CLIs · models.dev + manual · no model API calls',
    heroCardTitle: 'Model added', heroCard1: 'Provider detected', heroCard2: 'Credential resolved', heroCard3: 'Config written',
    review: 'Review', appTitle: 'Choose a model source', sourceManual: 'Manual configuration', sourceCatalog: 'models.dev catalog', sourceFilter: 'Search providers',
    appHint: 'Mouse, keyboard, both', seeWorkflow: 'See the workflow',
    productH2: 'One workspace, seven CLIs.', productSub: 'The left rail reads what is installed.',
    featuresH2: 'Configure models, not config files.', featuresSub: 'The adapter writes the target schema.',
    feat1Title: 'Search the catalog', feat1Body: 'Filter providers by name, API URL and model count without leaving the terminal.',
    feat2Title: 'Set the credential once', feat2Body: 'Reuse an existing key or choose an environment variable, pasted key, or no auth.',
    feat2Line1: 'The key itself is not written to config.', feat2Line2: 'Existing credentials are kept unchanged.',
    feat3Title: 'Select several models', feat3Body: 'Space toggles a model. Enter confirms the set and writes each adapter entry.',
    feat4Title: 'Keep reasoning effort', feat4Body: 'Copilot receives the supported effort levels and an optional default.',
    workflowH2: 'From catalog to configured model.', workflowSub: 'Three steps in one workspace.',
    step1Title: 'Choose the provider', step1Body: 'Search models.dev or enter a custom endpoint. The CLI rail stays in view.',
    step2Title: 'Resolve the key', step2Body: 'Use an environment variable, paste a key, or keep the credential already stored.',
    step3Title: 'Review and apply', step3Body: 'Inspect the selector, protocol and capabilities before anything is written.',
    clisH2: 'Seven local CLIs.', clisSub: 'Their real configuration schemas.',
    cliCopilot: 'providers.json · reasoning_effort', cliCodex: 'config.toml · model_providers', cliKimi: 'providers and models', cliClaude: 'settings.json · env', cliQwen: 'legacy providers schema', cliStep: 'models.json',
    installH2: 'Install omc in one command.', installSub: 'Binaries for six platforms, or npm.',
    installWinSub: 'PowerShell, x64 or ARM64.', installUnixSub: 'Shell script, x64 or ARM64.', installNpmSub: 'Node.js 22 or newer.', copy: 'Copy command', copied: 'Copied',
    faqH2: 'Questions about configuration.', faqSub: 'The short answers.',
    faq1Q: 'Does oh-my-cli call the model API?', faq1A: 'No. It writes the target CLI configuration and does not verify the key. Restart the target CLI after changing providers.',
    faq2Q: 'Where does the API key go?', faq2A: 'Prefer an environment variable. Copilot stores a command that reads it; Qwen, Kimi and Pi store a reference. Inline keys are masked in the TUI and stored in plain text.',
    faq3Q: 'Can I add more than one model?', faq3A: 'Yes. Press space in the model list to toggle several entries, then press enter to write them together.',
    faq4Q: 'Which CLIs are supported?', faq4A: 'Copilot CLI, Qwen Code, Codex, Kimi Code, Pi Coding Agent, Step Code and Claude Code. Each adapter uses that CLI\'s current schema.',
    closeH2: 'Configure your next model in oh-my-cli', footerLede: 'Model configuration for local coding CLIs.', footerProduct: 'Product', footerLegal: 'Legal',
    trademarks: 'Product names and logos are trademarks of their owners.', privacy: 'Privacy', terms: 'Terms',
    zh: '中文', enLabel: 'English', pause: 'Pause animation', play: 'Play animation',
    privacyTitle: 'Privacy', privacyBody: 'oh-my-cli does not collect usage data or call model APIs. It writes configuration files to the locations used by each target CLI. API keys should be stored in environment variables where possible.',
    termsTitle: 'Terms', termsBody: 'oh-my-cli is provided under the MIT License. It configures third-party CLI software but is not affiliated with the maintainers of Copilot, Codex, Kimi, Pi, Step or Claude Code.',
    back: 'Back to oh-my-cli', notFound: 'This page moved.', notFoundBody: 'The product, install commands and FAQ are one click up.',
  },
  zh: {
    skip: '跳到正文', brand: 'oh-my-cli', navProduct: '产品', navClis: 'CLI', navInstall: '安装', navFaq: '常见问题',
    menuModels: '模型', menuCatalog: 'models.dev 目录', menuCatalogSub: '提供商与模型', menuMulti: '多模型配置', menuMultiSub: '一次写入多个模型',
    menuControl: '控制', menuKeys: '键盘与鼠标', menuKeysSub: '为终端设计', menuInstall: '安装', menuInstallSub: '二进制与 npm',
    menuCardTitle: '搜索一次，配置任意 CLI', menuCardSub: '一个目录，七个 CLI', download: '下载 omc', viewSource: '查看源码',
    heroH1: '为编程团队设计的模型配置 CLI',
    heroLead: 'oh-my-cli 从 models.dev 或手动端点添加模型，支持 Copilot、Codex、Kimi、Pi、Step 和 Claude Code。选择提供商，设置密钥，审阅配置。',
    heroProof: '7 个 CLI · models.dev + 手动 · 不调用模型 API',
    heroCardTitle: '模型已添加', heroCard1: '已检测提供商', heroCard2: '已解析凭据', heroCard3: '配置已写入',
    review: '审阅', appTitle: '选择模型来源', sourceManual: '手动配置', sourceCatalog: 'models.dev 目录', sourceFilter: '搜索提供商',
    appHint: '鼠标、键盘均可', seeWorkflow: '查看流程',
    productH2: '一个工作区，七个 CLI。', productSub: '左侧栏读取已安装的程序。',
    featuresH2: '配置模型，而不是配置文件。', featuresSub: '适配器写入目标 CLI 的真实 schema。',
    feat1Title: '搜索目录', feat1Body: '按名称、API 地址和模型数量筛选提供商，无需离开终端。',
    feat2Title: '只设置一次密钥', feat2Body: '复用已有 Key，或选择环境变量、直接粘贴 Key、无认证。',
    feat2Line1: '密钥本身不会写入配置。', feat2Line2: '已有凭据会保持不变。',
    feat3Title: '选择多个模型', feat3Body: '空格勾选或取消模型，回车确认后一次性写入。',
    feat4Title: '保留思考强度', feat4Body: 'Copilot 会收到支持的思考强度等级和可选默认值。',
    workflowH2: '从目录到已配置模型。', workflowSub: '一个工作区，三个步骤。',
    step1Title: '选择提供商', step1Body: '搜索 models.dev 或输入自定义端点，CLI 侧栏始终保持可见。',
    step2Title: '解析密钥', step2Body: '使用环境变量、粘贴 Key，或保留已存储的凭据。',
    step3Title: '审阅并写入', step3Body: '写入前检查选择器、协议和能力配置。',
    clisH2: '七个本地 CLI。', clisSub: '各自真实的配置 schema。',
    cliCopilot: 'providers.json · reasoning_effort', cliCodex: 'config.toml · model_providers', cliKimi: 'providers 与 models', cliClaude: 'settings.json · env', cliQwen: 'legacy providers schema', cliStep: 'models.json',
    installH2: '一条命令安装 omc。', installSub: '六个平台的二进制，或使用 npm。',
    installWinSub: 'PowerShell，支持 x64 与 ARM64。', installUnixSub: 'Shell 脚本，支持 x64 与 ARM64。', installNpmSub: '需要 Node.js 22 或更高版本。', copy: '复制命令', copied: '已复制',
    faqH2: '关于配置的问题。', faqSub: '简短答案。',
    faq1Q: 'oh-my-cli 会调用模型 API 吗？', faq1A: '不会。它只写入目标 CLI 的配置，不验证 Key。修改提供商后请重启目标 CLI。',
    faq2Q: 'API Key 写在哪里？', faq2A: '优先使用环境变量。Copilot 写入读取命令；Qwen、Kimi 和 Pi 写入引用。TUI 中直接粘贴的 Key 会被掩码显示，但会以明文存入配置。',
    faq3Q: '可以一次添加多个模型吗？', faq3A: '可以。在模型列表中按空格勾选或取消，回车后一次性写入。',
    faq4Q: '支持哪些 CLI？', faq4A: 'Copilot CLI、Qwen Code、Codex、Kimi Code、Pi Coding Agent、Step Code 和 Claude Code。每个适配器都使用对应 CLI 当前的 schema。',
    closeH2: '用 oh-my-cli 配置下一个模型', footerLede: '为本地编程 CLI 配置模型。', footerProduct: '产品', footerLegal: '法律',
    trademarks: '产品名称与商标归各自所有者所有。', privacy: '隐私', terms: '条款',
    zh: '中文', enLabel: 'English', pause: '暂停动画', play: '播放动画',
    privacyTitle: '隐私', privacyBody: 'oh-my-cli 不收集使用数据，也不调用模型 API。它只写入各目标 CLI 使用的配置文件。尽可能通过环境变量保存 API Key。',
    termsTitle: '条款', termsBody: 'oh-my-cli 基于 MIT 许可证提供。它用于配置第三方 CLI，但与 Copilot、Codex、Kimi、Pi、Step 或 Claude Code 的维护者没有关联。',
    back: '返回 oh-my-cli', notFound: '这个页面已移动。', notFoundBody: '产品、安装命令和常见问题都在上方。',
  },
  zh: '中文', enLabel: 'English',
};

let lang = localStorage.getItem('omc-lang') || 'en';
if (!translations[lang]) lang = 'en';

function applyLang(next) {
  lang = next;
  document.documentElement.lang = next;
  localStorage.setItem('omc-lang', next);
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n;
    if (translations[next][key] !== undefined) el.textContent = translations[next][key];
  });
  document.querySelectorAll('[data-lang-label]').forEach((el) => {
    el.textContent = next === 'en' ? translations.en.zh : translations.zh.enLabel;
  });
  document.querySelectorAll('.loop-pause').forEach((btn) => {
    btn.setAttribute('aria-label', next === 'en' ? translations.en.pause : translations.zh.pause);
  });
}

document.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
  btn.addEventListener('click', () => applyLang(lang === 'en' ? 'zh' : 'en'));
});
applyLang(lang);

document.querySelectorAll('[data-copy]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(btn.dataset.copy);
      const original = btn.textContent;
      btn.textContent = lang === 'en' ? translations.en.copied : translations.zh.copied;
      setTimeout(() => { btn.textContent = original; }, 1600);
    } catch {
      btn.textContent = lang === 'en' ? translations.en.copy : translations.zh.copy;
    }
  });
});

const heroLoop = document.querySelector('[data-m-loop]');
if (heroLoop) {
  const pause = heroLoop.querySelector('.loop-pause');
  let paused = false;
  const setPaused = (value) => {
    paused = value;
    heroLoop.classList.toggle('is-running', !paused);
    heroLoop.classList.toggle('is-paused', paused);
    if (pause) {
      pause.setAttribute('aria-label', lang === 'en' ? (paused ? translations.en.play : translations.en.pause) : (paused ? translations.zh.play : translations.zh.pause));
      pause.innerHTML = paused
        ? '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 2l7 4-7 4z" fill="currentColor"/></svg>'
        : '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 2v8M9 2v8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    }
  };
  pause?.addEventListener('click', () => setPaused(!paused));
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const restart = () => {
    if (paused || reduced) return;
    heroLoop.classList.remove('is-running');
    void heroLoop.offsetWidth;
    heroLoop.classList.add('is-running');
  };
  if (reduced) setPaused(true);
  else setTimeout(() => { setPaused(false); restart(); }, 1800);
  setInterval(restart, 4200);
}
