/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Light mode brand tokens
        raspberry: '#5B3DF5',
        'pale-sky': '#E8DEFF',
        'deep-violet': '#24154D',
        'sakura-light': '#F7A9C4',
        // Dark mode brand tokens
        'dark-bg': '#090814',
        'dark-secondary': '#151126',
        'dark-primary': '#8B75FF',
        'dark-lavender': '#BCAEFF',
        'sakura-pink': '#FF9FCA',
        'dark-text': '#F5F1FF',
      },
      fontFamily: {
        orbitron: ['"Orbitron"', 'sans-serif'],
        jp: ['"Noto Sans JP"', 'sans-serif'],
        calligraphy: ['"Yuji Syuku"', 'serif'],
        sans: ['"Inter"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        'sakura-glow': '0 0 28px rgba(255, 159, 202, 0.28)',
        'cyber-glow': '0 0 32px rgba(139, 117, 255, 0.25)',
      },
    },
  },
  plugins: [],
};
