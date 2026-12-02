export default {
  "id": "dim",
  "name": "Dim",
  "description": "A softer, lower-contrast gray-blue dark palette. Applies when YouTube's appearance is set to Dark.",
  "version": "1.0.0",
  "authors": [
    "Antinity"
  ],
  "options": {
    "tint": {
      "type": "color",
      "label": "Background tint",
      "tooltip": "Base color of the dim background. Raised surfaces are lightened from it.",
      "default": "#15202b"
    },
    "text-brightness": {
      "type": "range",
      "label": "Text brightness",
      "tooltip": "Lower values make primary text softer.",
      "min": 60,
      "max": 100,
      "step": 5,
      "integer": true,
      "default": 90
    }
  }
};
