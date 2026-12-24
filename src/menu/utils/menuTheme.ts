import colors from 'tailwindcss/colors';
import themeClasses from '../themeClasses';

const luminance = (hex: string) => {
  const channels = [1, 3, 5].map(index => {
    const channel = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};

export function getMenuTheme(value?: string) {
  const name = typeof value === 'string' ? value.trim().toLowerCase() : '';
  let color: string = colors.slate[700];
  if (/^#[a-f\d]{6}$/.test(name)) {
    color = name;
  } else if (/^#[a-f\d]{3}$/.test(name)) {
    color = '#' + name.slice(1).split('').map(digit => digit.repeat(2)).join('');
  } else if (Object.prototype.hasOwnProperty.call(themeClasses, name)) {
    color = colors[name as keyof typeof themeClasses][500];
  }

  // Select the higher of the two contrast ratios so even extreme brand colors are readable.
  const light = luminance(color) + 0.05;
  const foreground = 1.05 / light >= light / 0.05 ? '#ffffff' : '#000000';
  return { color, foreground };
}
