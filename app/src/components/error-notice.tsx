import { ApiError } from '../lib/api'

export function ErrorNotice({ error, retry, retryLabel = 'Try again' }: { error: unknown; retry?: () => void; retryLabel?: string }) {
  return <div role="alert" className="notice"><p>{error instanceof Error ? error.message : 'Could not complete the request.'}</p>
    {error instanceof ApiError && error.status === 401 ? <a href="/orders">Start a new workspace</a> : retry && <button type="button" className="button" onClick={retry}>{retryLabel}</button>}
  </div>
}
