/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        somos: {
          bg: '#090D16',
          card: '#111827',
          accent: '#14F195',
          purple: '#9945FF',
        },
      },
    },
  },
  plugins: [],
};