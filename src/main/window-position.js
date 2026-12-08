'use strict';

function clampRect(rect, area) {
  const width = Math.min(rect.width, area.width);
  const height = Math.min(rect.height, area.height);
  const x = Math.min(Math.max(rect.x, area.x), area.x + area.width - width);
  const y = Math.min(Math.max(rect.y, area.y), area.y + area.height - height);
  return { x, y, width, height };
}

function panelBounds(rect, area, panelHeight) {
  return clampRect({ x: rect.x, y: rect.y, width: rect.width, height: panelHeight }, area);
}

module.exports = { clampRect, panelBounds };
