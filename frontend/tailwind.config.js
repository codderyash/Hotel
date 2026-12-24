/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#F0FDF4",
          100: "#DCFCE7",
          200: "#BBF7D0",
          600: "#166534",
          700: "#14532D",
          800: "#0F3D21",
          900: "#0A2B17",
        },
        accent: {
          50: "#FFFBEB",
          100: "#FEF3C7",
          200: "#FDE68A",
          500: "#F59E0B",
          600: "#D97706",
          700: "#B45309",
        },
        cream: {
          50: "#FFFDF9",
          100: "#FBF6EE",
          200: "#F2E9DA",
          300: "#E4D5BE",
        },
      },
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          '"Nirmala UI"',
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
      },
      boxShadow: {
        soft: "0 4px 16px -4px rgba(20, 83, 45, 0.08)",
        card: "0 1px 3px rgba(0, 0, 0, 0.05), 0 4px 12px -4px rgba(20, 83, 45, 0.06)",
      },
    },
  },
  plugins: [],
};
