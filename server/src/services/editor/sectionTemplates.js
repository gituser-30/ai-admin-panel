export const SECTION_TEMPLATES = [
  {
    key: 'hero-banner',
    name: 'Hero Banner',
    type: 'hero',
    description: 'Large headline, subtitle, call-to-action button, and background color.',
    html: `<section style="padding: 64px 24px; background-color: #991b1b; color: #ffffff; text-align: center;">
  <div style="max-width: 900px; margin: 0 auto;">
    <h1 style="font-size: 40px; font-weight: 700; margin: 0 0 16px;">Welcome to Our Campus</h1>
    <p style="font-size: 18px; line-height: 1.6; margin: 0 0 28px; opacity: 0.92;">Empowering learners with modern facilities, dedicated faculty, and academic excellence.</p>
    <a href="/about" style="display: inline-block; padding: 12px 28px; background-color: #ffffff; color: #991b1b; font-weight: 700; border-radius: 8px; text-decoration: none;">Learn More</a>
  </div>
</section>`
  },
  {
    key: 'image-carousel',
    name: 'Banner Image Carousel',
    type: 'hero',
    description: 'Horizontal scrollable banner gallery where you can add, replace, or remove slides.',
    html: `<section style="padding: 24px 16px; background-color: #f8fafc;">
  <div style="max-width: 1200px; margin: 0 auto;">
    <div style="display: flex; gap: 16px; overflow-x: auto; scroll-snap-type: x mandatory; padding-bottom: 8px;">
      <div style="flex: 0 0 100%; scroll-snap-align: start; position: relative; border-radius: 12px; overflow: hidden; background-color: #1e293b;">
        <img src="https://placehold.co/1200x420/991b1b/ffffff?text=Banner+Slide+1" alt="Banner Slide 1" style="width: 100%; height: 380px; object-fit: cover; display: block;" />
        <div style="padding: 16px 24px; background-color: #991b1b; color: #ffffff;">
          <h3 style="margin: 0 0 4px; font-size: 20px; font-weight: 700;">Featured Announcement</h3>
          <p style="margin: 0; font-size: 14px; opacity: 0.9;">Click any slide to replace the picture or click "Add Another Like This" to add more banners.</p>
        </div>
      </div>
    </div>
  </div>
</section>`
  },
  {
    key: 'text-image-split',
    name: 'Text & Picture Side-by-Side',
    type: 'section',
    description: 'Two-column layout with a picture on one side and text + button on the other.',
    html: `<section style="padding: 48px 24px; background-color: #ffffff; color: #1e293b;">
  <div style="max-width: 1140px; margin: 0 auto; display: flex; flex-wrap: wrap; align-items: center; gap: 32px;">
    <div style="flex: 1 1 320px;">
      <img src="https://placehold.co/640x420/e2e8f0/334155?text=Your+Picture" alt="Section picture" style="width: 100%; border-radius: 12px; display: block;" />
    </div>
    <div style="flex: 1 1 320px;">
      <h2 style="font-size: 28px; font-weight: 700; margin: 0 0 12px; color: #0f172a;">About This Program</h2>
      <p style="font-size: 16px; line-height: 1.7; margin: 0 0 20px; color: #475569;">Write a clear description here. Click the text to edit it, or click the picture on the left to upload your own photo.</p>
      <a href="/contact" style="display: inline-block; padding: 10px 22px; background-color: #991b1b; color: #ffffff; font-weight: 600; border-radius: 8px; text-decoration: none;">Get Started</a>
    </div>
  </div>
</section>`
  },
  {
    key: 'cards-grid',
    name: '3-Column Feature Cards',
    type: 'cards',
    description: 'Three cards in a row — click any card to duplicate, edit, or remove.',
    html: `<section style="padding: 48px 24px; background-color: #f8fafc; color: #1e293b;">
  <div style="max-width: 1140px; margin: 0 auto;">
    <h2 style="font-size: 28px; font-weight: 700; text-align: center; margin: 0 0 28px; color: #0f172a;">Key Highlights</h2>
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 20px;">
      <div style="background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px;">
        <h3 style="font-size: 18px; font-weight: 700; margin: 0 0 8px; color: #991b1b;">Highlight One</h3>
        <p style="font-size: 14px; line-height: 1.6; margin: 0; color: #475569;">Describe an achievement, department, or service here.</p>
      </div>
      <div style="background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px;">
        <h3 style="font-size: 18px; font-weight: 700; margin: 0 0 8px; color: #991b1b;">Highlight Two</h3>
        <p style="font-size: 14px; line-height: 1.6; margin: 0; color: #475569;">Describe another key feature or update here.</p>
      </div>
      <div style="background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px;">
        <h3 style="font-size: 18px; font-weight: 700; margin: 0 0 8px; color: #991b1b;">Highlight Three</h3>
        <p style="font-size: 14px; line-height: 1.6; margin: 0; color: #475569;">Add more cards anytime using "Add Another Like This".</p>
      </div>
    </div>
  </div>
</section>`
  },
  {
    key: 'announcement-bar',
    name: 'Announcement / Notice Strip',
    type: 'section',
    description: 'Slim highlighted banner for important notices, dates, or links.',
    html: `<section style="padding: 14px 20px; background-color: #fef3c7; color: #92400e; text-align: center;">
  <div style="max-width: 1140px; margin: 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 12px;">
    <span style="font-weight: 600; font-size: 15px;">Important Notice: Admissions are open for the upcoming academic year.</span>
    <a href="/admissions" style="display: inline-block; padding: 6px 14px; background-color: #991b1b; color: #ffffff; font-size: 13px; font-weight: 600; border-radius: 6px; text-decoration: none;">View Details</a>
  </div>
</section>`
  },
  {
    key: 'cta-banner',
    name: 'Call-to-Action Strip',
    type: 'cta',
    description: 'Centered banner with a title and action button.',
    html: `<section style="padding: 40px 24px; background-color: #0f172a; color: #ffffff; text-align: center;">
  <div style="max-width: 800px; margin: 0 auto;">
    <h2 style="font-size: 26px; font-weight: 700; margin: 0 0 10px;">Have Questions?</h2>
    <p style="font-size: 15px; margin: 0 0 20px; opacity: 0.85;">Reach out to our team for guidance and support.</p>
    <a href="/contact" style="display: inline-block; padding: 10px 24px; background-color: #dc2626; color: #ffffff; font-weight: 600; border-radius: 8px; text-decoration: none;">Contact Us</a>
  </div>
</section>`
  }
];
