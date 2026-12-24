/**
 * Official offline Marathi names & descriptions (including exact Thali components)
 * for Shree Prasad Khanaval (श्री प्रसाद खानावळ) — 4 categories, 27 items.
 */

export const CATEGORY_MR: Record<string, string> = {
  breakfast: "नाश्ता",
  Breakfast: "नाश्ता",
  "main-course": "जेवण",
  "Main Course": "जेवण",
  thali: "थाळी",
  Thali: "थाळी",
  "fish-fry": "फ्राय",
  "Fish Fry": "फ्राय",
};

export const ITEM_MR: Record<string, { name: string; desc?: string }> = {
  // Category 1: Breakfast | नाश्ता (8)
  Tea: { name: "चहा" },
  Coffee: { name: "कॉफी" },
  "Pineapple Sheera": { name: "पायनॅपल शिरा" },
  "Kanda Poha": { name: "कांदापोहे" },
  Upma: { name: "उपमा" },
  "Misal Pav": { name: "मिसळ पाव" },
  "Omelette Pav (Single)": { name: "ऑम्लेट पाव (सिंगल)" },
  "Bhurji Pav (Single)": { name: "भुर्जी पाव (सिंगल)" },

  // Category 2: Main Course | जेवण (9)
  Bhakri: { name: "भाकरी" },
  Chapati: { name: "चपाती" },
  "Rice (1 Bowl)": { name: "भात (१ वाटी)" },
  Solkadhi: { name: "सोलकढी" },
  Modak: { name: "मोदक" },
  "Puran Poli": { name: "पुरणपोळी" },
  "Sukat Bhakri": { name: "सुकट भाकरी" },
  "Chicken Bhakri": { name: "चिकन भाकरी" },
  "Prawn Masala": { name: "कोलंबी मसाला" },

  // Category 3: Thali | थाळी (7) — exact official components
  "Veg Thali": {
    name: "व्हेज थाळी",
    desc: "डाळ, भात, चपाती, लोणचं.",
  },
  "Chicken Thali": {
    name: "चिकन थाळी",
    desc: "भात, चपाती, चिकन.",
  },
  "Egg Thali": {
    name: "अंडा थाळी",
    desc: "भात, चपाती, अंडा करी.",
  },
  "Prawn Thali": {
    name: "कोलंबी थाळी",
    desc: "चपाती, भात, कोलंबी, रस्सा.",
  },
  "Pomfret Thali": {
    name: "पापलेट थाळी",
    desc: "भात, चपाती, पापलेट फ्राय, कोलंबी रस्सा.",
  },
  "Surmai Thali": {
    name: "सुरमई थाळी",
    desc: "भात, चपाती, सुरमई फ्राय, कोलंबी रस्सा.",
  },
  "Bangda Thali": {
    name: "बांगडा थाळी",
    desc: "भात, चपाती, बांगडा फ्राय, कोलंबी रस्सा.",
  },

  // Category 4: Fish Fry | फ्राय (3)
  "Pomfret Fry": { name: "पापलेट फ्राय" },
  "Surmai Fry": { name: "सुरमई फ्राय" },
  "Bangda Fry": { name: "बांगडा फ्राय" },
};
