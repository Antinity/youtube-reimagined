import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  communityAssetUrl, communityKey, communitySourceUrl, loadCommunityCatalog, prepareCommunityInstall, reportModuleUrl,
  sharingGuideUrl, watchCommunityInstallStates,
  type CommunityCatalog, type CommunityInstallState, type CommunityKind, type CommunityModule,
} from '@/data/community';
import { fallbackPreview } from '@/theme-engine/preview';
import { AppIcon } from './Icon';
import { useConfirm } from './Confirm';
import { Search } from './Shell';

const discordUrl = 'https://discord.gg/SaHkUuWc2K';
type Filter = 'all' | CommunityKind;
const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'plugin', label: 'Plugins' },
  { value: 'theme', label: 'Themes' },
];
const kindLabels: Record<CommunityKind, string> = { plugin: 'Plugin', theme: 'Theme' };

/** The outcome of the most recent install, shown on the module it belongs to. */
type Outcome = { key: string; errors: string[] } | { key: string; installed: 'installed' | 'updated' };

function message(cause: unknown) {
  return cause instanceof Error ? cause.message : String(cause);
}

function ModulePreview({ path, className }: { path: string; className: string }) {
  const [failed, setFailed] = useState(false);
  return <img className={className} src={failed ? fallbackPreview : communityAssetUrl(path)} alt=""
    loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

export function DiscoverPage({ detail, openDetail, closeDetail, openModule }: {
  detail?: string; openDetail: (key: string) => void; closeDetail: () => void;
  openModule: (kind: CommunityKind, id: string) => void;
}) {
  const [catalog, setCatalog] = useState<CommunityCatalog>();
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [states, setStates] = useState<ReadonlyMap<string, CommunityInstallState>>();
  const [stateError, setStateError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [installing, setInstalling] = useState<string>();
  const [outcome, setOutcome] = useState<Outcome>();
  const installLock = useRef(false);
  const mounted = useRef(true);
  const confirm = useConfirm();

  async function load(refresh: boolean) {
    setLoading(true);
    setLoadError('');
    try {
      const next = await loadCommunityCatalog({ refresh });
      if (mounted.current) setCatalog(next);
    } catch (cause) {
      console.error(cause);
      if (mounted.current) setLoadError(message(cause));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    void load(false);
    return () => { mounted.current = false; };
  }, []);

  const modules = catalog?.modules;
  useEffect(() => {
    if (!modules) return;
    return watchCommunityInstallStates(modules, (next) => {
      setStateError('');
      setStates(next);
    }, (cause) => {
      console.error(cause);
      setStateError(`Could not check installed modules. ${message(cause)}`);
    });
  }, [modules]);

  async function install(module: CommunityModule) {
    const key = communityKey(module);
    if (installLock.current) return;
    installLock.current = true;
    setInstalling(key);
    setOutcome(undefined);
    const update = states?.get(key)?.status === 'update';
    try {
      const preview = await prepareCommunityInstall(module);
      if (preview.errors.length) {
        if (mounted.current) setOutcome({ key, errors: preview.errors });
        return;
      }
      const replaced = preview.modules.find((candidate) => candidate.replaces)?.replaces;
      const turnedOff = module.kind === 'plugin' ? ' It stays off until you turn it on in Plugins.' : '';
      if (replaced && !await confirm(update ? {
        title: `Update ${module.name} to v${module.version}?`,
        message: `This replaces version ${replaced.version} and keeps your settings.${turnedOff}`,
        action: 'Update',
      } : {
        title: `Replace ${module.name}?`,
        message: `This replaces your installed copy (version ${replaced.version}) with version ${module.version} from Discover.${turnedOff}`,
        action: 'Replace and install',
        destructive: true,
      })) return;
      const { installModuleImport } = await import('@/data/module-import');
      await installModuleImport(preview);
      if (mounted.current) setOutcome({ key, installed: replaced ? 'updated' : 'installed' });
    } catch (cause) {
      console.error(cause);
      if (mounted.current) setOutcome({ key, errors: [message(cause)] });
    } finally {
      installLock.current = false;
      if (mounted.current) setInstalling(undefined);
    }
  }

  function action(module: CommunityModule) {
    const key = communityKey(module);
    const state = states?.get(key);
    const { name } = module;
    if (installing === key) return <button className="primary" disabled aria-busy="true">
      {state?.status === 'update' ? 'Updating…' : 'Installing…'}</button>;
    if (state?.status === 'installed') return <button aria-label={`Manage ${name}`}
      onClick={() => openModule(module.kind, module.id)}>Manage</button>;
    if (state?.status === 'blocked') return <span className="discover-unavailable">Unavailable</span>;
    if (state?.status === 'update') return <button className="primary" aria-label={`Update ${name} to v${module.version}`}
      disabled={Boolean(installing)} onClick={() => { void install(module); }}>Update to v{module.version}</button>;
    return <button className="primary" aria-label={`Install ${name}`} disabled={!state || Boolean(installing)}
      onClick={() => { void install(module); }}>Install</button>;
  }

  function feedback(module: CommunityModule): ReactNode {
    const key = communityKey(module);
    const state = states?.get(key);
    const blocked = state?.status === 'blocked' && <p className="discover-note">{state.reason}</p>;
    if (outcome?.key !== key) return blocked;
    if ('errors' in outcome) return <div className="discover-feedback">
      {outcome.errors.map((issue, index) => <p key={index} className="notice error" role="alert">{issue}</p>)}
    </div>;
    const verb = outcome.installed === 'updated' ? 'Updated' : 'Installed';
    return <div className="notice discover-feedback" role="status">
      <p>{verb} {module.name}.{module.kind === 'plugin' && ' Turn it on in Plugins.'}</p>
      <button className="primary" onClick={() => openModule(module.kind, module.id)}>
        {module.kind === 'plugin' ? 'Open in Plugins' : 'Open in Themes'}</button>
    </div>;
  }

  const caution = <p className="discover-caution">
    <AppIcon name="warning" size={16} />
    <span>Plugins can access and modify YouTube. Community modules are reviewed, not guaranteed. Only install what you trust.</span>
  </p>;

  const notices = <>
    {catalog && loadError && <div className="notice error discover-retry" role="alert"><p>{loadError}</p>
      <button onClick={() => { void load(true); }} disabled={loading}>{loading ? 'Retrying…' : 'Retry'}</button></div>}
    {catalog?.stale && !loadError && <div className="notice discover-retry" role="status"><p>Showing saved results. Couldn't refresh.</p>
      <button onClick={() => { void load(true); }} disabled={loading}>{loading ? 'Retrying…' : 'Retry'}</button></div>}
    {stateError && <p className="notice error" role="alert">{stateError}</p>}
  </>;

  if (!catalog) return <section className="page discover-page">
    <h1 className="visually-hidden">Discover</h1>
    {loadError ? <div className="notice error discover-retry" role="alert"><p>{loadError}</p>
      <button onClick={() => { void load(true); }} disabled={loading}>{loading ? 'Retrying…' : 'Retry'}</button></div>
      : <>
        <p className="visually-hidden" role="status">Loading community plugins and themes…</p>
        <div className="discover-skeleton" aria-hidden="true">
          <span className="skeleton-block skeleton-search" />
          {[0, 1, 2].map((index) => <div className="skeleton-card" key={index}>
            <span className="skeleton-block" />
            <span className="skeleton-block" />
            <span className="skeleton-block" />
          </div>)}
        </div>
      </>}
    {!loading && <ShareFooter />}
  </section>;

  if (detail) {
    const module = catalog.modules.find((item) => communityKey(item) === detail);
    if (!module) return <section className="page discover-page">
      {notices}
      <p>This module is no longer listed in Discover.</p>
      <button className="text-button" onClick={closeDetail}>Back to Discover</button>
    </section>;
    const homepage = module.homepage?.startsWith('https://') ? module.homepage : undefined;
    const state = states?.get(detail);
    const installedVersion = state?.status === 'update' ? state.version : undefined;
    return <section className="page discover-page">
      {notices}
      <article className="module-details discover-details">
        {module.preview && <ModulePreview key={module.preview} path={module.preview} className="discover-detail-preview" />}
        <div className="detail-header">
          <div>
            <h1>{module.name}</h1>
            <p>{kindLabels[module.kind]} · v{module.version}{installedVersion && ` · Installed v${installedVersion}`}</p>
          </div>
        </div>
        <p className="discover-description-full">{module.description}</p>
        <div className="discover-detail-action">{action(module)}</div>
        {feedback(module)}
        <section>
          <h2>Authors</h2>
          <p>{module.authors.join(' & ') || 'No authors listed'}</p>
          <p className="secondary">Catalog version {module.version}</p>
          {module.license && <p className="secondary">License: {module.license}</p>}
        </section>
        <section>
          <h2>Links</h2>
          <ul className="discover-links">
            {homepage && <li><a href={homepage} target="_blank" rel="noreferrer"><AppIcon name="web" size={18} /> Homepage</a></li>}
            <li><a href={communitySourceUrl(module)} target="_blank" rel="noreferrer"><AppIcon name="source" size={18} /> View source</a></li>
            <li><a href={reportModuleUrl} target="_blank" rel="noreferrer"><AppIcon name="flag" size={18} /> Report a problem</a></li>
          </ul>
        </section>
        {caution}
      </article>
    </section>;
  }

  const search = query.trim().toLowerCase();
  const ofKind = catalog.modules.filter((module) => filter === 'all' || module.kind === filter);
  const matches = ofKind.filter((module) => !search ||
    [module.name, module.description, ...module.authors].some((text) => text.toLowerCase().includes(search)));
  const noun = filter === 'plugin' ? 'plugins' : filter === 'theme' ? 'themes' : 'plugins or themes';

  return <section className="page discover-page">
    <h1 className="visually-hidden">Discover</h1>
    {notices}
    <Search label="Search plugins and themes" value={query} setValue={setQuery} />
    <fieldset className="segmented">
      <legend className="visually-hidden">Show</legend>
      {filters.map((item) => <label key={item.value}>
        <input type="radio" name="discover-filter" value={item.value} checked={filter === item.value}
          onChange={() => setFilter(item.value)} />
        <span>{item.label}</span>
      </label>)}
    </fieldset>
    {caution}
    {catalog.modules.length === 0
      ? <p className="empty">No community plugins or themes yet. Be the first to share one.</p>
      : matches.length === 0 && <p className="empty">{search ? `No ${noun} match your search.` : `No community ${noun} yet.`}</p>}
    <div className="cards">
      {matches.map((module) => {
        const key = communityKey(module);
        return <article className="plugin-card discover-card" key={key}>
          {module.preview && <ModulePreview key={module.preview} path={module.preview} className="discover-preview" />}
          <div className="card-top">
            <h2><button className="discover-open" aria-label={`${module.name} details`}
              onClick={() => openDetail(key)}>{module.name}</button></h2>
            {action(module)}
          </div>
          <p className="discover-meta">
            {kindLabels[module.kind]} · v{module.version}{module.authors.length > 0 && ` · ${module.authors.join(', ')}`}
          </p>
          <p className="discover-description">{module.description}</p>
          {feedback(module)}
        </article>;
      })}
    </div>
    <ShareFooter />
  </section>;
}

function ShareFooter() {
  return <footer className="discover-share">
    <h2><AppIcon name="share" size={18} /> Share your plugin or theme</h2>
    <p>Submit it to the community catalog for review, or talk it over with other makers.</p>
    <div className="discover-share-links">
      <a href={sharingGuideUrl} target="_blank" rel="noreferrer">How to share</a>
      <a className="discord-link" href={discordUrl} target="_blank" rel="noreferrer">
        <AppIcon name="discord" size={18} /> Join Discord
      </a>
    </div>
  </footer>;
}
