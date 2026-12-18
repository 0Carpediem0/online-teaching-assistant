// The sample is too light for white lettering. Keep surfaces and foregrounds separate.
const cream = {
  accent: '#fef5e5',
  foreground: '#49351f',
  ink: '#35291d',
  muted: '#70604e',
  link: '#765023',
  line: '#e8dac7',
  edge: '#cda976',
  hover: '#f7e5c7',
  bg: '#fcf9f4',
  meter: '#a46c27',
  shadow: '#49351f24'
};

export function applyTheme(doc: Document, bbb = false) {
  const root = doc.documentElement;
  const theme = bbb ? 'bbb' : 'telemost';
  if (root.dataset.platform === theme) return;
  root.dataset.platform = theme;
  for (const [name, value] of Object.entries(cream)) {
    const property = '--bbb-' + name;
    if (bbb) root.style.setProperty(property, value);
    else root.style.removeProperty(property);
  }
}
