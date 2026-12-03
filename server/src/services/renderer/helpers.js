import Handlebars from 'handlebars';

let registered = false;

export function registerHandlebarsHelpers() {
  if (registered) return;
  registered = true;

  Handlebars.registerHelper('eq', (a, b) => a === b);

  Handlebars.registerHelper('url', (val) => {
    if (!val) return '#';
    return typeof val === 'object' ? val.url || '#' : String(val);
  });

  Handlebars.registerHelper('date', (val) => {
    if (!val) return '';
    try {
      return new Date(val).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });
    } catch {
      return String(val);
    }
  });

  Handlebars.registerHelper('safe', (val) => {
    return new Handlebars.SafeString(val || '');
  });
}
