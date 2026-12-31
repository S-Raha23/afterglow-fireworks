import Afterglow from '@/components/Afterglow'

// The sample sky starts loading with the page itself, so there is something to touch sooner.
export default function Page() {
  return (<>
    <link rel="preload" as="fetch" crossOrigin="anonymous" href="/sample/wide.sky" media="(min-aspect-ratio: 1/1)" />
    <link rel="preload" as="fetch" crossOrigin="anonymous" href="/sample/tall.sky" media="(max-aspect-ratio: 9999/10000)" />
    <Afterglow />
  </>)
}
