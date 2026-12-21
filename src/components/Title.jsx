// Original block lettering for the masthead. One grid unit is one pixel
// in the artwork. Keep the actual heading available to assistive technology.
const letters = {
  W: [11, 'M0 1h2v6h1v2h1V5h3v4h1V7h1V1h2v7h-1v2H9v1H7v-1H6V8H5v2H4v1H2v-1H1V8H0Z'],
  a: [7, 'M1 4h5v1h1v6H1v-1H0V8h1V7h4V6H1ZM2 8h3v1H2Z'],
  l: [2, 'M0 1h2v10H0Z'],
  r: [6, 'M0 4h2v1h1V4h3v2H3v1H2v4H0Z'],
  u: [7, 'M0 4h2v5h3V4h2v7H1v-1H0Z'],
  s: [7, 'M1 4h6v2H2v1h4v1h1v2H6v1H0V9h5V8H1V7H0V5h1Z'],
  t: [5, 'M1 2h2v2h2v2H3v3h2v2H2v-1H1V6H0V4h1Z'],
  o: [7, 'M1 4h5v1h1v5H6v1H1v-1H0V5h1ZM2 6h3v3H2Z'],
  g: [7, 'M1 4h6v9H6v1H1v-2h4v-1H1v-1H0V5h1ZM2 6h3v3H2Z'],
  e: [7, 'M1 4h5v1h1v3H2v1h5v2H1v-1H0V5h1ZM2 6h3v1H2Z'],
  x: [7, 'M0 4h2v1h1v1h1V5h1V4h2v2H6v1H5v1h1v1h1v2H5v-1H4V9H3v1H2v1H0V9h1V8h1V7H1V6H0Z'],
  p: [7, 'M0 4h6v1h1v5H6v1H2v3H0ZM2 6h3v3H2Z'],
}

const title = 'Walrus storage explorer'
const words = title.split(' ').map((word) => {
  let width = 0
  const paths = Array.from(word, (letter, i) => {
    const [advance, path] = letters[letter]
    const offset = width
    width += advance + 1
    return <path key={i} transform={'translate(' + offset + ' 0)'} d={path} />
  })
  return (
    <svg
      key={word}
      aria-hidden="true"
      viewBox={'0 0 ' + (width - 1) + ' 14'}
      shapeRendering="crispEdges"
      fill="currentColor"
      fillRule="evenodd"
    >
      {paths}
    </svg>
  )
})

export function Title() {
  return (
    <h1 className="title">
      <span className="visually-hidden">{title}</span>
      {words}
    </h1>
  )
}
