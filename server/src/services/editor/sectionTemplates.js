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
  },
  {
    key: 'data-table',
    name: 'Data Table',
    type: 'section',
    description: 'Clean table where you can click any cell to add/remove rows and columns.',
    html: `<section style="padding: 40px 24px; background-color: #ffffff; color: #1e293b;">
  <div style="max-width: 1140px; margin: 0 auto;">
    <h2 style="font-size: 26px; font-weight: 700; margin: 0 0 16px; color: #0f172a;">Schedule &amp; Details</h2>
    <div style="overflow-x: auto;">
      <table style="width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1; font-size: 14px;">
        <thead>
          <tr style="background-color: #991b1b; color: #ffffff;">
            <th style="padding: 12px; border: 1px solid #cbd5e1; text-align: left;">Sr. No.</th>
            <th style="padding: 12px; border: 1px solid #cbd5e1; text-align: left;">Title / Program</th>
            <th style="padding: 12px; border: 1px solid #cbd5e1; text-align: left;">Details</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="padding: 10px 12px; border: 1px solid #cbd5e1;">1</td>
            <td style="padding: 10px 12px; border: 1px solid #cbd5e1;">Item One</td>
            <td style="padding: 10px 12px; border: 1px solid #cbd5e1;">Click any cell to edit, or add rows and columns.</td>
          </tr>
          <tr>
            <td style="padding: 10px 12px; border: 1px solid #cbd5e1;">2</td>
            <td style="padding: 10px 12px; border: 1px solid #cbd5e1;">Item Two</td>
            <td style="padding: 10px 12px; border: 1px solid #cbd5e1;">Sample description text.</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</section>`
  },
  {
    key: 'contact-form',
    name: 'Inquiry / Contact Form',
    type: 'form',
    description: 'Working form where you can add, edit, or remove fields anytime.',
    html: `<section style="padding: 48px 24px; background-color: #f8fafc; color: #1e293b;">
  <div style="max-width: 680px; margin: 0 auto;">
    <form method="post" style="padding: 28px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px;">
      <h2 style="font-size: 24px; font-weight: 700; margin: 0 0 8px; color: #0f172a;">Send Us a Message</h2>
      <p style="font-size: 14px; margin: 0 0 20px; color: #475569;">Fill in your details below and our office will get back to you.</p>
      <div class="mb-3" style="margin-bottom: 14px;">
        <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">Full Name</label>
        <input type="text" name="name" placeholder="Enter your full name" required style="width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;" />
      </div>
      <div class="mb-3" style="margin-bottom: 14px;">
        <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">Email Address</label>
        <input type="email" name="email" placeholder="you@example.com" required style="width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;" />
      </div>
      <div class="mb-3" style="margin-bottom: 14px;">
        <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">Phone Number</label>
        <input type="tel" name="phone" placeholder="+91 98765 43210" style="width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;" />
      </div>
      <div class="mb-3" style="margin-bottom: 18px;">
        <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">Message</label>
        <textarea name="message" rows="4" placeholder="Write your message here..." style="width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;"></textarea>
      </div>
      <button type="submit" style="padding: 11px 26px; background-color: #991b1b; color: #ffffff; border: 0; border-radius: 8px; font-weight: 600; font-size: 14px; cursor: pointer;">Submit Inquiry</button>
    </form>
  </div>
</section>`
  },
  {
    key: 'video-embed',
    name: 'Video Showcase',
    type: 'section',
    description: 'Embed a YouTube, Vimeo, or MP4 video with title and description.',
    html: `<section style="padding: 48px 24px; background-color: #ffffff; color: #1e293b;">
  <div style="max-width: 900px; margin: 0 auto; text-align: center;">
    <h2 style="font-size: 28px; font-weight: 700; margin: 0 0 10px; color: #0f172a;">Campus Video</h2>
    <p style="font-size: 15px; margin: 0 0 24px; color: #475569;">Click the video below to paste any YouTube or Vimeo link.</p>
    <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" title="Campus Video" style="width: 100%; height: 440px; border: 0; border-radius: 12px;" allowfullscreen></iframe>
  </div>
</section>`
  },
  {
    key: 'faq-accordion',
    name: 'FAQ / Expandable Questions',
    type: 'section',
    description: 'Collapsible questions and answers — click any item to duplicate or edit.',
    html: `<section style="padding: 48px 24px; background-color: #f8fafc; color: #1e293b;">
  <div style="max-width: 860px; margin: 0 auto;">
    <h2 style="font-size: 28px; font-weight: 700; margin: 0 0 20px; color: #0f172a;">Frequently Asked Questions</h2>
    <details style="margin: 0 0 12px; padding: 14px 18px; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff;">
      <summary style="font-weight: 600; font-size: 15px; cursor: pointer; color: #0f172a;">How do I apply for admission?</summary>
      <p style="margin: 10px 0 0; font-size: 14px; line-height: 1.6; color: #475569;">Visit the Admissions page and follow the online registration instructions.</p>
    </details>
    <details style="margin: 0 0 12px; padding: 14px 18px; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff;">
      <summary style="font-weight: 600; font-size: 15px; cursor: pointer; color: #0f172a;">What documents are required?</summary>
      <p style="margin: 10px 0 0; font-size: 14px; line-height: 1.6; color: #475569;">Marksheets, transfer certificate, identity proof, and passport-size photographs.</p>
    </details>
  </div>
</section>`
  },
  {
    key: 'page-banner',
    name: 'Page Title Banner',
    type: 'hero',
    description: 'Clean page header banner with title and short description — great for starting a new page.',
    html: `<section style="padding: 44px 24px; background-color: #991b1b; color: #ffffff;">
  <div style="max-width: 1140px; margin: 0 auto;">
    <h1 style="font-size: 34px; font-weight: 700; margin: 0 0 8px;">Page Title</h1>
    <p style="font-size: 16px; margin: 0; opacity: 0.9;">Write a short introduction or subtitle for this page.</p>
  </div>
</section>`
  },
  {
    key: 'notice-board',
    name: 'Notices & Circulars List',
    type: 'section',
    description: 'Dated notices and announcements with downloadable PDF links.',
    html: `<section style="padding: 40px 24px; background-color: #ffffff; color: #1e293b;">
  <div style="max-width: 1000px; margin: 0 auto;">
    <h2 style="font-size: 26px; font-weight: 700; margin: 0 0 18px; color: #0f172a;">Latest Notices &amp; Circulars</h2>
    <ul style="list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 12px;">
      <li style="padding: 16px; border: 1px solid #e2e8f0; border-left: 4px solid #991b1b; border-radius: 10px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;">
        <div>
          <div style="font-size: 12px; color: #64748b; font-weight: 600;">16 Dec 2026</div>
          <div style="font-size: 15px; font-weight: 700; color: #0f172a;">Important Academic Notice Title</div>
        </div>
        <a href="#" style="display: inline-block; padding: 8px 16px; background-color: #991b1b; color: #ffffff; font-size: 13px; font-weight: 600; border-radius: 8px; text-decoration: none;">Download PDF</a>
      </li>
      <li style="padding: 16px; border: 1px solid #e2e8f0; border-left: 4px solid #991b1b; border-radius: 10px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;">
        <div>
          <div style="font-size: 12px; color: #64748b; font-weight: 600;">10 Dec 2026</div>
          <div style="font-size: 15px; font-weight: 700; color: #0f172a;">Examination Schedule Circular</div>
        </div>
        <a href="#" style="display: inline-block; padding: 8px 16px; background-color: #991b1b; color: #ffffff; font-size: 13px; font-weight: 600; border-radius: 8px; text-decoration: none;">Download PDF</a>
      </li>
    </ul>
  </div>
</section>`
  },
  {
    key: 'photo-gallery',
    name: 'Photo Gallery Grid',
    type: 'gallery',
    description: 'Responsive photo grid — click any photo to upload, resize, or add more photos.',
    html: `<section style="padding: 48px 24px; background-color: #f8fafc; color: #1e293b;">
  <div style="max-width: 1140px; margin: 0 auto;">
    <h2 style="font-size: 28px; font-weight: 700; text-align: center; margin: 0 0 24px; color: #0f172a;">Campus Photo Gallery</h2>
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 20px;">
      <div style="background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
        <img src="https://placehold.co/600x400/e2e8f0/334155?text=Photo+1" alt="Gallery photo 1" style="width: 100%; height: 220px; object-fit: cover; display: block;" />
        <p style="padding: 12px 16px; margin: 0; font-size: 14px; font-weight: 600; color: #1e293b;">Event Caption One</p>
      </div>
      <div style="background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
        <img src="https://placehold.co/600x400/e2e8f0/334155?text=Photo+2" alt="Gallery photo 2" style="width: 100%; height: 220px; object-fit: cover; display: block;" />
        <p style="padding: 12px 16px; margin: 0; font-size: 14px; font-weight: 600; color: #1e293b;">Event Caption Two</p>
      </div>
      <div style="background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
        <img src="https://placehold.co/600x400/e2e8f0/334155?text=Photo+3" alt="Gallery photo 3" style="width: 100%; height: 220px; object-fit: cover; display: block;" />
        <p style="padding: 12px 16px; margin: 0; font-size: 14px; font-weight: 600; color: #1e293b;">Event Caption Three</p>
      </div>
    </div>
  </div>
</section>`
  },
  {
    key: 'faculty-cards',
    name: 'Faculty & Staff Profiles',
    type: 'cards',
    description: 'Faculty member cards with photo, name, designation, and qualification.',
    html: `<section style="padding: 48px 24px; background-color: #ffffff; color: #1e293b;">
  <div style="max-width: 1140px; margin: 0 auto;">
    <h2 style="font-size: 28px; font-weight: 700; text-align: center; margin: 0 0 28px; color: #0f172a;">Faculty Members</h2>
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 20px;">
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; text-align: center;">
        <img src="https://placehold.co/200x200/cbd5e1/334155?text=Photo" alt="Faculty member" style="width: 110px; height: 110px; object-fit: cover; border-radius: 9999px; margin: 0 auto 12px; display: block;" />
        <h3 style="font-size: 17px; font-weight: 700; margin: 0 0 4px; color: #0f172a;">Prof. Full Name</h3>
        <div style="font-size: 13px; font-weight: 600; color: #991b1b; margin-bottom: 6px;">Assistant Professor</div>
        <p style="font-size: 13px; margin: 0; color: #475569;">M.Com, NET, Ph.D.</p>
      </div>
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; text-align: center;">
        <img src="https://placehold.co/200x200/cbd5e1/334155?text=Photo" alt="Faculty member" style="width: 110px; height: 110px; object-fit: cover; border-radius: 9999px; margin: 0 auto 12px; display: block;" />
        <h3 style="font-size: 17px; font-weight: 700; margin: 0 0 4px; color: #0f172a;">Prof. Full Name</h3>
        <div style="font-size: 13px; font-weight: 600; color: #991b1b; margin-bottom: 6px;">Head of Department</div>
        <p style="font-size: 13px; margin: 0; color: #475569;">M.Sc., M.Phil.</p>
      </div>
    </div>
  </div>
</section>`
  },
  {
    key: 'map-contact',
    name: 'Campus Address & Map',
    type: 'section',
    description: 'College address, phone, email, and embedded Google Map.',
    html: `<section style="padding: 48px 24px; background-color: #ffffff; color: #1e293b;">
  <div style="max-width: 1140px; margin: 0 auto; display: flex; flex-wrap: wrap; gap: 28px; align-items: stretch;">
    <div style="flex: 1 1 320px; padding: 24px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="font-size: 24px; font-weight: 700; margin: 0 0 14px; color: #0f172a;">Visit Our Campus</h2>
      <p style="font-size: 14px; line-height: 1.7; margin: 0 0 10px; color: #334155;"><strong>Address:</strong> Kharkar Alley, Thane (W), Maharashtra 400601</p>
      <p style="font-size: 14px; line-height: 1.7; margin: 0 0 10px; color: #334155;"><strong>Phone:</strong> +91 22 2533 0000</p>
      <p style="font-size: 14px; line-height: 1.7; margin: 0; color: #334155;"><strong>Email:</strong> info@nktt.edu.in</p>
    </div>
    <div style="flex: 1 1 400px; min-height: 280px;">
      <iframe src="https://maps.google.com/maps?q=NKT%20College%20Thane&t=&z=15&ie=UTF8&iwloc=&output=embed" title="Campus Map" style="width: 100%; height: 300px; border: 0; border-radius: 12px;" loading="lazy"></iframe>
    </div>
  </div>
</section>`
  }
];
