module.exports = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bronze: { DEFAULT: '#9E7647', hover: '#8A653A' },
        champagne: '#E2B887',
        obsidian: '#12100E',
        ivory: '#FAF7F2',
        canvas: 'var(--canvas)',
        surface: 'var(--surface)',
        ink: 'var(--ink)',
        muted: 'var(--muted)',
        'gold-ring': 'var(--gold-ring)',
      },
      backgroundImage: { 'soft-gold': 'var(--gold-gradient)' },
    },
  },
  plugins: [],
}

