/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0d2438',
        panel: '#12293c',
        accent: '#d9a441'
      }
    }
  },
  plugins: []
};
