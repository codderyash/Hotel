/**
 * Local offline Marathi names & short descriptions for demo categories & menu items.
 * Preserves existing MySQL records untouched and cleanly falls back to the item's
 * stored English text for any newly added custom dishes.
 */

export const CATEGORY_MR: Record<string, string> = {
  starters: "स्टार्टर्स",
  "Starters": "स्टार्टर्स",
  "main-course": "मुख्य जेवण",
  "Main Course": "मुख्य जेवण",
  "biryani-rice": "बिर्याणी व भात",
  "Biryani & Rice": "बिर्याणी व भात",
  "breads-sides": "पोळी / रोटी व इतर",
  "Breads & Sides": "पोळी / रोटी व इतर",
  beverages: "पेये",
  "Beverages": "पेये",
  desserts: "गोड पदार्थ",
  "Desserts": "गोड पदार्थ",
};

export const ITEM_MR: Record<string, { name: string; desc?: string }> = {
  "Paneer Tikka Classic": {
    name: "पनीर टिक्का",
    desc: "मसाल्यात मुरवून भाजलेले पनीर व हिरवी चटणी.",
  },
  "Crispy Corn Chilli Pepper": {
    name: "कुरकुरीत कॉर्न",
    desc: "काळी मिरी व शिमला मिरचीसोबत तळलेले गोड मक्याचे दाणे.",
  },
  "Tandoori Chicken Wings": {
    name: "तंदुरी चिकन विंग्ज",
    desc: "मसालेदार तंदुरी चिकन विंग्ज.",
  },
  "Mushroom Bruschetta": {
    name: "मशरूम ब्रुशेटा",
    desc: "लसूण बटर मशरूम व भाजलेला ब्रेड.",
  },
  "Paneer Butter Masala": {
    name: "पनीर बटर मसाला",
    desc: "मऊ पनीर व स्वादिष्ट टोमॅटो-काजू ग्रेव्ही.",
  },
  "Dal Makhani Heritage": {
    name: "दाल मखनी",
    desc: "मंद आचेवर शिजवलेली दाट व चवदार काळ्या उडदाची डाळ.",
  },
  "Butter Chicken Supreme": {
    name: "बटर चिकन",
    desc: "बटर व टोमॅटो ग्रेव्हीतील मऊ तंदुरी चिकन.",
  },
  "Malabar Prawn Curry": {
    name: "कोळंबी करी",
    desc: "नारळाच्या रसात बनवलेली स्वादिष्ट कोळंबी करी.",
  },
  "Hyderabadi Veg Dum Biryani": {
    name: "व्हेज दम बिर्याणी",
    desc: "भाज्या व सुगंधी बासमती तांदळाची दम बिर्याणी.",
  },
  "Signature Chicken Dum Biryani": {
    name: "चिकन दम बिर्याणी",
    desc: "मसालेदार चिकन व सुगंधी बासमती दम बिर्याणी.",
  },
  "Jeera Pulao": {
    name: "जिरा भात",
    desc: "तुपात जिऱ्याची फोडणी दिलेला मोकळा बासमती भात.",
  },
  "Butter Garlic Naan": {
    name: "बटर लसूण नान",
    desc: "लसूण बटर लावलेली मऊ तंदुरी नान.",
  },
  "Tandoori Roti": {
    name: "तंदुरी रोटी",
    desc: "गरमागरम गव्हाची तंदुरी रोटी.",
  },
  "Cucumber Mint Raita": {
    name: "काकडी पुदिना रायता",
    desc: "थंड दही, काकडी व पुदिन्याचा रायता.",
  },
  "Mango Lassi": {
    name: "आंबा लस्सी",
    desc: "हापूस आंबा व घट्ट दह्याची थंड लस्सी.",
  },
  "Fresh Lime Soda": {
    name: "लिंबू सरबत सोडा",
    desc: "थंडगार गोड किंवा खारट लिंबू सोडा.",
  },
  "Filter Coffee": {
    name: "फिल्टर कॉफी",
    desc: "दाट व गरमागरम साउथ इंडियन फिल्टर कॉफी.",
  },
  "Warm Gulab Jamun": {
    name: "गरमागरम गुलाबजाम",
    desc: "वेलची पाकात मुरवलेले मऊ गुलाबजाम.",
  },
};
