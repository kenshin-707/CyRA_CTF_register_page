/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Primary & Accent Brand Tokens
        'indigo-brand': '#5B3DF5',
        raspberry: '#C80858',
        'raspberry-bright': '#E11D6D',
        'raspberry-rose': '#FF6B9E',
        'ice-sky': '#E1F2FB',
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
        'cyber-glow': '0 0 32px rgba(91, 61, 245, 0.26)',
        'raspberry-glow': '0 0 28px rgba(200, 8, 88, 0.26)',
        'raspberry-dark-glow': '0 0 30px rgba(225, 29, 109, 0.34)',
      },
    },
  },
  plugins: [],
};
