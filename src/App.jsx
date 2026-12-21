import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Globe,
  LayoutGrid,
  Moon,
  Network,
  Newspaper,
  Search,
  Star,
  Sun,
  WalletCards,
} from 'lucide-react'
import { Chart } from './components/Chart'
import { Title } from './components/Title'
import { Stats, Fresh, DataNotice } from './components/Stats'
import { NetworkPage, Commitment, Activity } from './components/Network'
import { Headlines, Updates } from './components/Updates'
import { Inspector } from './components/Inspector'
import { Portfolio } from './components/Portfolio'
import { Collection } from './components/Collection'
import { useDashboard } from './hooks/useDashboard'
import { useWatchlist } from './hooks/useWatchlist'
import {
  EXAMPLES,
  inspect,
  LookupError,
  objectId,
  resolveInput,
  checkContent,
  contentId,
} from './utils/walrus'
import { read, store } from './utils/cache'
import './dashboard.css'

const pages = [
  ['dashboard', 'Dashboard', LayoutGrid],
  ['network', 'Network', Network],
  ['portfolio', 'Portfolio', WalletCards],
  ['watchlist', 'Watchlist', Star],
  ['updates', 'Updates', Newspaper],
]

function Header({ theme, toggle, page, board }) {
  return (
    <header>
      <div className="wrap header">
        <a href="#dashboard" className="brand">
          <img src="/mark.svg" alt="" />
          Blobboard
        </a>
        <nav>
          {pages.map(([key, title, Icon]) => (
            <a key={key} href={'#' + key} aria-current={page === key ? 'page' : undefined}>
              <Icon size={16} />
              {title}
            </a>
          ))}
        </nav>
        <div className="tools">
          <a
            href="#network/sources"
            title="View data sources"
            className={'mainnet ' + (board.stale.length ? 'saved' : '')}
          >
            <i />
            Mainnet
          </a>
          <button
            className="icon-btn"
            onClick={toggle}
            aria-label={theme === 'light' ? 'Use dark theme' : 'Use light theme'}
          >
            {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
          </button>
        </div>
      </div>
    </header>
  )
}

function Explore({ open, search }) {
  return (
    <section className="hero">
      <Title />
      <p>Look up a blob, check a site, or explore a Sui address.</p>
      <form
        className="search"
        onSubmit={(e) => {
          e.preventDefault()
          open(search.current.value, { auto: true })
        }}
      >
        <Search size={19} />
        <input
          ref={search}
          required
          aria-label="Object ID, Walrus site or address"
          placeholder="Blob ID, site or Sui address"
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="none"
        />
        <button className="primary">
          Inspect <ArrowRight size={17} />
        </button>
      </form>
      <div className="examples">
        Try an example
        <button onClick={() => open(EXAMPLES.Blob)}>
          <Box size={14} />
          Blob
        </button>
        <button onClick={() => open(EXAMPLES.Site)}>
          <Globe size={14} />
          Site
        </button>
        <button onClick={() => open(EXAMPLES.Blob, { showOwner: true })}>
          <WalletCards size={14} />
          Address
        </button>
      </div>
    </section>
  )
}

function App() {
  const [theme, setTheme] = useState(() => read('theme', 'light'))
  const [hash, setHash] = useState(location.hash)
  const [route, tab] = hash.slice(1).split('/')
  const page = pages.some(([key]) => key === route) ? route : 'dashboard'
  const board = useDashboard()
  const watch = useWatchlist(board.refresh)
  const [result, setResult] = useState(null)
  const [message, setMessage] = useState('')
  const [address, setAddress] = useState('')
  const [fallbackAddress, setFallbackAddress] = useState(false)
  const search = useRef(null)
  const pending = useRef(null)
  const focusSearch = useRef(false)
  const lookup = useRef(null)

  function close() {
    pending.current?.abort()
    setResult(null)
    if (location.hash.startsWith('#inspect/')) {
      history.replaceState(null, '', '#dashboard')
      setHash('#dashboard')
    }
  }
  function goOwner(id, fallback = false) {
    close()
    setAddress(id)
    setFallbackAddress(fallback)
    location.hash = 'portfolio'
  }
  async function open(input, options = {}) {
    setMessage('')
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    let id = options.savedId || objectId(input)
    setResult({ input, id, options })
    try {
      const resolved = await resolveInput(input, controller.signal)
      if (controller.signal.aborted) return
      if (resolved.contentId) {
        const item = await checkContent(resolved.contentId, controller.signal)
        if (!controller.signal.aborted) setResult({ input, item })
        return
      }
      if (options.savedId && resolved.id !== options.savedId)
        throw new LookupError(
          'The saved name now points to a different object. Check the name separately before replacing this entry.',
        )
      id = resolved.id
      if (resolved.isAddress) {
        goOwner(id)
        return
      }
      const item = await inspect(id, controller.signal, { tryAddress: options.auto })
      if (controller.signal.aborted) return
      if (options.showOwner) {
        const owner = objectId(item.owner)
        if (!owner) throw new LookupError('The example has no direct owner. Try a public Sui address.')
        goOwner(owner)
        return
      }
      if (item.kind === 'Address') {
        goOwner(id, true)
        return
      }
      if (resolved.name) {
        item.domain = resolved.name
        item.domainEnd = resolved.domainEnd
      }
      setResult({ input, id, item })
    } catch (error) {
      if (controller.signal.aborted) return
      setResult({
        input,
        id,
        options,
        error:
          error instanceof LookupError
            ? error.message
            : contentId(input)
              ? 'The Mainnet aggregator did not respond. This does not establish whether the blob is still stored.'
              : 'The Mainnet lookup failed. Try again or check the network sources.',
      })
    }
  }
  useEffect(() => {
    lookup.current = open
  })
  useEffect(() => {
    const navigate = () => {
      const hash = location.hash
      pending.current?.abort()
      setResult(null)
      setHash(hash)
      setMessage('')
      window.scrollTo(0, 0)
      if (hash.startsWith('#inspect/')) {
        const id = hash.slice(9)
        if (id && /^[\w@.-]+$/.test(id)) lookup.current(id)
      } else if (hash.startsWith('#portfolio/')) {
        setAddress(objectId(hash.slice(11)) ?? '')
        setFallbackAddress(false)
      }
    }
    const timer = setTimeout(navigate, 0)
    window.addEventListener('hashchange', navigate)
    return () => {
      window.removeEventListener('hashchange', navigate)
      clearTimeout(timer)
      pending.current?.abort()
    }
  }, [])
  useEffect(() => {
    if (page === 'dashboard' && focusSearch.current) {
      search.current.focus()
      focusSearch.current = false
    }
    const title = pages.find(([key]) => key === page)[1]
    document.title = 'Blobboard · ' + (page === 'dashboard' ? 'Walrus Storage Explorer' : title)
  }, [page])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    store('theme', theme)
  }, [theme])
  useEffect(() => {
    if (!message) return
    const timeout = setTimeout(() => setMessage(''), 4200)
    return () => clearTimeout(timeout)
  }, [message])
  function add() {
    if (page === 'dashboard') {
      search.current.focus()
      search.current.select()
    } else {
      focusSearch.current = true
      location.hash = 'dashboard'
    }
  }
  function save(item, label) {
    watch.upsert([{ ...item, label }])
    close()
    setMessage('Saved to your watchlist.')
  }
  function saveMany(items) {
    watch.upsert(items)
    setMessage(
      'Saved ' + items.length + ' ' + (items.length === 1 ? 'item' : 'items') + ' to your watchlist.',
    )
  }
  function remove(id) {
    watch.remove(id)
    close()
    setMessage('Removed from your watchlist.')
  }
  const saved = watch.items.find((i) => i.id === result?.id)
  const collection = { board, watch, open, add }
  return (
    <>
      <Header
        page={page}
        theme={theme}
        board={board}
        toggle={() => setTheme(theme === 'light' ? 'dark' : 'light')}
      />
      <main className="wrap">
        {page === 'dashboard' && <Explore open={open} search={search} />}
        {!watch.persisted && (
          <p className="notice">Browser storage unavailable. Changes will only last for this session.</p>
        )}
        <DataNotice board={board} />
        {page === 'dashboard' && (
          <div className="stack dashboard">
            <section aria-label="Network overview">
              <div className="heading">
                <h2>Network overview</h2>
                <Fresh board={board} />
              </div>
              <Stats board={board} />
            </section>
            <div className="lower">
              <Chart board={board} />
              {watch.items.length ? (
                <Collection {...collection} compact />
              ) : (
                <Commitment network={board.network} compact />
              )}
            </div>
            <div className="lower">
              <Activity board={board} open={open} compact />
              <Headlines board={board} />
            </div>
          </div>
        )}
        {page === 'network' && <NetworkPage {...{ board, tab, open }} />}
        {page === 'portfolio' && (
          <Portfolio
            {...{ address, fallbackAddress, board, open, saveMany }}
            setAddress={(id) => {
              setFallbackAddress(false)
              setAddress(id)
              if (location.hash !== '#portfolio') {
                history.replaceState(null, '', '#portfolio')
                setHash('#portfolio')
              }
            }}
            items={watch.items}
          />
        )}
        {page === 'watchlist' && <Collection {...collection} />}
        {page === 'updates' && <Updates board={board} />}
        {result && (
          <Inspector
            key={result.input}
            {...{ result, saved, board, open, close, save, remove, goOwner }}
          />
        )}
        {message && (
          <div className="toast" role="status">
            {message}
            {page !== 'watchlist' && (
              <a href="#watchlist">
                View <ArrowRight size={14} />
              </a>
            )}
          </div>
        )}
      </main>
      <footer className="wrap">
        <span>
          Built by <a href="https://x.com/Reset_sui">Reset.sui</a> for Walrus
        </span>
        <a href="#network/sources">Data sources</a>
        <a href="https://docs.wal.app/">Docs</a>
        <a href="https://costcalculator.wal.app/">Cost calculator</a>
        <a href="https://github.com/reset-codes/blobboard">
          GitHub <ArrowUpRight size={14} />
        </a>
      </footer>
    </>
  )
}

export default App
