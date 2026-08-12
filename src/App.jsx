import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';

/* ============================================================
   THREE.JS HERO — lightweight, correctly composited glass shapes.
   Perf rules followed here:
   - Loop only runs while the hero is on screen (IntersectionObserver)
     and the tab is visible (visibilitychange). No orphaned RAF loops.
   - Sizing happens after layout settles (double rAF) so shapes don't
     look distorted/cropped on first paint.
   - depthWrite: false on every transparent mesh — this is what fixes
     the "elements look wrong" glitching: overlapping transparent glass
     without it fights the depth buffer and produces broken-looking
     hard edges/holes as shapes cross each other.
   - Few draw calls: 5 shapes, no per-shape wireframe children, capped
     pixel ratio, mouse input throttled via rAF instead of raw events.
   ============================================================ */
function GlassField() {
  const mountRef = useRef(null);
  const sectionRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    const section = sectionRef.current;
    if (!mount || !section) return;

    let width = mount.clientWidth || 1;
    let height = mount.clientHeight || 1;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0, 10);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const light1 = new THREE.PointLight(0x5eead4, 3, 30);
    light1.position.set(4, 3, 6);
    scene.add(light1);
    const light2 = new THREE.PointLight(0x818cf8, 2.2, 30);
    light2.position.set(-5, -2, 4);
    scene.add(light2);

    const group = new THREE.Group();
    scene.add(group);

    const geoDefs = [
      () => new THREE.IcosahedronGeometry(1, 0),
      () => new THREE.OctahedronGeometry(1, 0),
      () => new THREE.TorusGeometry(0.75, 0.22, 10, 36),
    ];
    const palette = [0x5eead4, 0x7dd3fc, 0x818cf8, 0xa5b4fc, 0x5eead4];

    const geos = [];
    const shapes = [];
    const COUNT = 5;
    for (let i = 0; i < COUNT; i++) {
      const geo = geoDefs[i % geoDefs.length]();
      geos.push(geo);

      const material = new THREE.MeshStandardMaterial({
        color: palette[i],
        transparent: true,
        opacity: 0.16,
        roughness: 0.25,
        metalness: 0.1,
        depthWrite: false, // prevents the transparent-overlap glitching
      });
      const mesh = new THREE.Mesh(geo, material);
      mesh.renderOrder = i;

      const scale = 0.6 + Math.random() * 0.7;
      mesh.scale.setScalar(scale);
      // spread shapes so they don't stack in the same depth band (avoids visual mush)
      const angle = (i / COUNT) * Math.PI * 2;
      mesh.position.set(
        Math.cos(angle) * (2.6 + Math.random() * 1.6),
        Math.sin(angle) * (1.8 + Math.random() * 1.2),
        (Math.random() - 0.5) * 3 - 1
      );
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);

      mesh.userData = {
        rotSpeed: new THREE.Vector3((Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.15, (Math.random() - 0.5) * 0.08),
        floatOffset: Math.random() * Math.PI * 2,
        floatSpeed: 0.3 + Math.random() * 0.35,
        baseY: mesh.position.y,
      };

      group.add(mesh);
      shapes.push(mesh);
    }

    const mouse = { x: 0, y: 0 };
    const targetRot = { x: 0, y: 0 };
    let rafPending = false;
    const handleMouseMove = (e) => {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        const rect = section.getBoundingClientRect();
        mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        rafPending = false;
      });
    };
    window.addEventListener('mousemove', handleMouseMove, { passive: true });

    let raf = null;
    let running = false;
    const clock = new THREE.Clock();

    const animate = () => {
      if (!running) return;
      const t = clock.getElapsedTime();
      targetRot.y += (mouse.x * 0.25 - targetRot.y) * 0.02;
      targetRot.x += (-mouse.y * 0.15 - targetRot.x) * 0.02;
      group.rotation.y = targetRot.y;
      group.rotation.x = targetRot.x;

      shapes.forEach((mesh) => {
        const { rotSpeed, floatOffset, floatSpeed, baseY } = mesh.userData;
        mesh.rotation.x += rotSpeed.x * 0.01;
        mesh.rotation.y += rotSpeed.y * 0.01;
        mesh.rotation.z += rotSpeed.z * 0.01;
        mesh.position.y = baseY + Math.sin(t * floatSpeed + floatOffset) * 0.3;
      });

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };

    const start = () => {
      if (running) return;
      running = true;
      clock.start();
      raf = requestAnimationFrame(animate);
    };
    const stop = () => {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    };

    // Only render while the hero is actually visible on screen.
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && document.visibilityState === 'visible') start();
        else stop();
      },
      { threshold: 0.05 }
    );
    io.observe(section);

    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') stop();
      else if (section.getBoundingClientRect().top < window.innerHeight) start();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Resize after layout settles (fixes distorted first paint)
    const resize = () => {
      width = mount.clientWidth || 1;
      height = mount.clientHeight || 1;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    requestAnimationFrame(() => requestAnimationFrame(resize));

    const ro = new ResizeObserver(() => resize());
    ro.observe(mount);

    return () => {
      stop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('mousemove', handleMouseMove);
      geos.forEach((g) => g.dispose());
      shapes.forEach((m) => m.material.dispose());
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div ref={sectionRef} className="absolute inset-0 z-0 pointer-events-none">
      <div ref={mountRef} className="w-full h-full" />
    </div>
  );
}

/* ============================================================
   Cursor-tracked glass highlight — throttled via rAF so rapid
   mouse movement doesn't fire a style write every pixel.
   ============================================================ */
function useGlassSpot() {
  const pending = useRef(false);
  const onMove = useCallback((e) => {
    const card = e.currentTarget;
    if (pending.current) return;
    pending.current = true;
    const x = e.clientX;
    const y = e.clientY;
    requestAnimationFrame(() => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${x - rect.left}px`);
      card.style.setProperty('--my', `${y - rect.top}px`);
      pending.current = false;
    });
  }, []);
  return onMove;
}

/* Scroll-reveal wrapper — IntersectionObserver only, no scroll listener */
function Reveal({ children, className = '', as: Tag = 'div', delay = 0 }) {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag ref={ref} className={`${className} reveal-el ${inView ? 'reveal-in' : ''}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </Tag>
  );
}

/* Thin scroll-progress bar at the very top — single rAF-throttled
   scroll listener, updates a CSS transform (GPU-cheap, no reflow). */
function ScrollProgress() {
  const barRef = useRef(null);
  useEffect(() => {
    let ticking = false;
    const update = () => {
      const h = document.documentElement;
      const scrolled = h.scrollTop;
      const max = h.scrollHeight - h.clientHeight;
      const pct = max > 0 ? scrolled / max : 0;
      if (barRef.current) barRef.current.style.transform = `scaleX(${pct})`;
      ticking = false;
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <div className="fixed top-0 left-0 w-full h-[2.5px] z-[60] bg-white/5">
      <div ref={barRef} className="h-full w-full origin-left bg-gradient-to-r from-cyan-400 via-sky-300 to-indigo-400" style={{ transform: 'scaleX(0)' }} />
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState('web');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [consultModalOpen, setConsultModalOpen] = useState(false);

  const [estimatorType, setEstimatorType] = useState('web');
  const [estimatorScope, setEstimatorScope] = useState('medium');
  const [estimatorSpeed, setEstimatorSpeed] = useState('standard');
  const [selectedFeatures, setSelectedFeatures] = useState(['auth', 'database']);

  const [portfolioCategory, setPortfolioCategory] = useState('all');
  const [faqSearch, setFaqSearch] = useState('');
  const [openFaq, setOpenFaq] = useState(0);

  const [formSubmitted, setFormSubmitted] = useState(false);
  const [activeProcess, setActiveProcess] = useState(0);
  const [scrolled, setScrolled] = useState(false);

  const spot = useGlassSpot();

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        setScrolled(window.scrollY > 24);
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const servicesData = {
    web: {
      title: 'Web & SaaS Development',
      badge: 'ENTERPRISE READY',
      icon: '🌐',
      tagline: 'Ultra-fast, scalable web applications, microservices, and React/Next.js architectures.',
      features: [
        'Full-Stack React, Next.js & Node.js Architectures',
        'Custom WordPress & High-Scale Enterprise CMS',
        'Tailored Laravel & Python Microservices',
        'PWA (Progressive Web Apps) & Responsive UI',
        'RESTful API & GraphQL Integrations',
      ],
      techs: ['React.js', 'Next.js', 'Node.js', 'Laravel', 'WordPress', 'Tailwind CSS', 'TypeScript'],
    },
    software: {
      title: 'Custom Software Engineering',
      badge: 'TAILORED ERP & CRM',
      icon: '⚙️',
      tagline: 'Architecting complex business automation software, ERPs, CRMs, and Cloud APIs.',
      features: [
        'Cloud-Native Architecture (AWS / GCP / Azure)',
        'Database Architecture & Performance Tuning',
        'Automated Business Workflow Platforms',
        'Legacy Code Refactoring & Security Audits',
        'Docker & Kubernetes Containerization',
      ],
      techs: ['Python', 'PostgreSQL', 'Docker', 'AWS', 'GraphQL', 'Redis', 'Node.js'],
    },
    ecommerce: {
      title: 'E-Commerce & Marketplaces',
      badge: 'HIGH CONVERSION',
      icon: '🛒',
      tagline: 'Converting clicks into revenue with headless Shopify, WooCommerce, and global integrations.',
      features: [
        'Headless Shopify & Custom Liquid Solutions',
        'Multi-vendor Marketplace Platforms',
        'Automated Payment & Logistics Gateway Sync',
        'Omnichannel Inventory Management',
        'Sub-second Page Load Speed Optimization',
      ],
      techs: ['Shopify Plus', 'WooCommerce', 'Stripe API', 'Magento', 'React', 'Node.js'],
    },
    marketing: {
      title: 'Digital Marketing & GEO (AI Search)',
      badge: 'NEXT-GEN SEO',
      icon: '⚡',
      tagline: 'Dominating AI-era Generative Engine Optimization (GEO), Google Search & Meta PPC.',
      features: [
        'Generative Engine Optimization (GEO for ChatGPT/Perplexity)',
        'Technical SEO & Content Authority Building',
        'High-ROI Performance Marketing (Google & Meta)',
        'Conversion Funnel Tracking & Data Analytics',
        'Omnichannel Lead Nurturing Workflows',
      ],
      techs: ['GEO AI', 'Google Analytics 4', 'Google Ads', 'Meta Ads', 'HubSpot', 'Semrush'],
    },
    design: {
      title: 'UI/UX & Visual Design',
      badge: 'CREATIVE HUB',
      icon: '🎨',
      tagline: 'Creating intuitive user interfaces and unforgettable digital brand identities.',
      features: [
        'Deep User Research & Wireframing',
        'Design System Development & Tokens',
        'Interactive Clickable Prototypes',
        'Brand Identity & Logo Crafting',
        'Accessibility (WCAG) & Mobile First UI',
      ],
      techs: ['Figma', 'Design Systems', 'Prototyping', 'UI Kits', 'Lottie Animations'],
    },
    growth: {
      title: 'Business Scaling & Consulting',
      badge: 'GLOBAL EXPANSION',
      icon: '🚀',
      tagline: 'End-to-end technical strategy to take local businesses to global markets seamlessly.',
      features: [
        'Strategic CTO Advisory & Tech Audits',
        'Marketplace Acceleration & Scaling',
        'Continuous Performance & Security Retainers',
        'Data-Driven Growth Experiments',
        'Dedicated Engineering Squads',
      ],
      techs: ['Strategy', 'BI Dashboards', 'DevOps', 'Market Expansion'],
    },
  };

  const portfolioItems = [
    { id: 1, title: 'Fintech Core SaaS Platform', category: 'web', metrics: '+340% User Growth', desc: 'Architected a high-concurrency microservices platform handling 1.2M monthly transactions.', tech: ['React', 'Node.js', 'PostgreSQL', 'AWS'], imageBg: 'from-cyan-500/20 to-blue-600/10' },
    { id: 2, title: 'Omnichannel Fashion Storefront', category: 'ecommerce', metrics: '2.4x Revenue Increase', desc: 'Custom Headless Shopify store with sub-second loading time and global currency checkout.', tech: ['Shopify Plus', 'Next.js', 'Tailwind'], imageBg: 'from-violet-500/20 to-fuchsia-500/10' },
    { id: 3, title: 'Healthcare Cloud ERP & Mobile App', category: 'software', metrics: '99.99% Uptime', desc: 'HIPAA-compliant patient portal and hospital management system with automated scheduling.', tech: ['Python', 'Flutter', 'Docker', 'GCP'], imageBg: 'from-emerald-500/20 to-teal-500/10' },
    { id: 4, title: 'Generative AI Search Dominance', category: 'marketing', metrics: '#1 AI Search Citations', desc: 'Comprehensive GEO strategy placing brand solutions in top AI model recommendations.', tech: ['GEO AI', 'SEO', 'Analytics'], imageBg: 'from-amber-500/20 to-orange-500/10' },
  ];

  const processSteps = [
    { num: '01', title: 'Discovery & Blueprint', subtitle: 'Strategy & Tech Stack Choice', desc: 'We analyze target user personas, security requirements, and business goals to draft a comprehensive technical roadmap.', deliverable: 'Product Requirement Doc (PRD) & Tech Architecture Map' },
    { num: '02', title: 'UI/UX & Prototyping', subtitle: 'Human-Centric Interfaces', desc: 'Interactive wireframes and high-fidelity design systems crafted to maximize conversion and user retention.', deliverable: 'Clickable Figma Prototype & UI Component Library' },
    { num: '03', title: 'Agile Sprint Execution', subtitle: 'Clean, Scalable Code', desc: 'Modular full-stack development with bi-weekly sprint demos, automated testing, and CI/CD pipelines.', deliverable: 'Staging Server Build & Weekly Progress Reports' },
    { num: '04', title: 'QA, Security & Launch', subtitle: 'Zero-Downtime Deployment', desc: 'Penetration testing, page speed optimization, cross-device QA, and seamless cloud server setup.', deliverable: 'Production Deployment, Source Code & Documentation' },
  ];

  const faqs = [
    { q: 'What makes Tcongs Infotech stand out from traditional IT agencies?', a: "We don't just deliver code; we build business assets. With over 8 years of engineering experience, we blend cutting-edge technical stacks (React, Next.js, Cloud APIs) with modern growth strategies like Generative Engine Optimization (GEO) to guarantee high ROI." },
    { q: 'What is Generative Engine Optimization (GEO) and why do I need it?', a: 'GEO is the evolution of traditional SEO for the AI age. As customers switch to AI engines (ChatGPT, Perplexity, Gemini) for solutions, GEO ensures your brand is explicitly cited and recommended as the primary solution in generated responses.' },
    { q: 'How fast can you launch our project?', a: 'Depending on scope, standard enterprise web applications and custom e-commerce stores take between 3 to 6 weeks. Complex enterprise software or multi-platform mobile apps take 8 to 12 weeks with milestone-based delivery.' },
    { q: 'Do you offer post-launch maintenance and retainer support?', a: 'Yes! We provide dedicated retainer plans covering server monitoring, speed optimization, security updates, bug fixes, and continuous feature development.' },
    { q: 'Can you work with our existing in-house engineering team?', a: 'Absolutely. We offer team augmentation, dedicated squad models, and co-development where our engineers integrate directly into your Jira/GitHub workflows.' },
  ];

  const calculateEstimate = () => {
    let base = 1500;
    if (estimatorType === 'software') base = 3500;
    if (estimatorType === 'ecommerce') base = 2500;
    if (estimatorType === 'marketing') base = 1200;
    let multiplier = 1;
    if (estimatorScope === 'large') multiplier = 1.8;
    if (estimatorScope === 'enterprise') multiplier = 2.8;
    let speedAdd = 0;
    if (estimatorSpeed === 'express') speedAdd = 800;
    const featureAdd = selectedFeatures.length * 350;
    const minEst = Math.round(base * multiplier + speedAdd + featureAdd);
    const maxEst = Math.round(minEst * 1.35);
    return { min: minEst, max: maxEst };
  };

  const toggleFeature = (featId) => {
    setSelectedFeatures((prev) => (prev.includes(featId) ? prev.filter((id) => id !== featId) : [...prev, featId]));
  };

  const filteredFaqs = faqs.filter((f) => f.q.toLowerCase().includes(faqSearch.toLowerCase()) || f.a.toLowerCase().includes(faqSearch.toLowerCase()));
  const filteredPortfolio = portfolioCategory === 'all' ? portfolioItems : portfolioItems.filter((item) => item.category === portfolioCategory);

  return (
    <div className="bg-[#05060a] text-gray-100 min-h-screen font-body selection:bg-cyan-400 selection:text-black relative overflow-x-hidden">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500;700&display=swap');

        html { scroll-behavior: smooth; }
        .font-body { font-family: 'Inter', ui-sans-serif, sans-serif; }
        .font-display { font-family: 'Space Grotesk', ui-sans-serif, sans-serif; }
        .font-mono { font-family: 'JetBrains Mono', ui-monospace, monospace !important; }

        /* ---- Two-tier glass system ----
           glass-strong: used only on the handful of hero/major panels.
           glass: used on secondary cards.
           chip: flat, no blur — used for every small badge/tag so we
           aren't stacking dozens of backdrop-filter layers on screen
           at once (that stacking is the main cause of scroll jank). */
        .glass-strong {
          background: rgba(255,255,255,0.06);
          backdrop-filter: blur(20px) saturate(150%);
          -webkit-backdrop-filter: blur(20px) saturate(150%);
          border: 1px solid rgba(255,255,255,0.11);
          box-shadow: inset 0 1px 0 rgba(255,255,255,0.09), 0 10px 30px rgba(0,0,0,0.4);
        }
        .glass {
          background: rgba(255,255,255,0.045);
          border: 1px solid rgba(255,255,255,0.09);
          box-shadow: inset 0 1px 0 rgba(255,255,255,0.06);
        }
        .chip {
          background: rgba(255,255,255,0.055);
          border: 1px solid rgba(255,255,255,0.1);
        }

        .glass-spot { position: relative; overflow: hidden; }
        .glass-spot::before {
          content: '';
          position: absolute;
          inset: 0;
          background: radial-gradient(280px circle at var(--mx, 50%) var(--my, 50%), rgba(94,234,212,0.13), transparent 65%);
          opacity: 0;
          transition: opacity 0.35s ease;
          pointer-events: none;
        }
        .glass-spot:hover::before { opacity: 1; }

        .shine-btn { position: relative; overflow: hidden; }
        .shine-btn::after {
          content: '';
          position: absolute;
          top: 0; left: -75%;
          width: 45%; height: 100%;
          background: linear-gradient(115deg, transparent, rgba(255,255,255,0.5), transparent);
          transform: skewX(-18deg);
          transition: left 0.65s ease;
        }
        .shine-btn:hover::after { left: 125%; }

        @keyframes floaty { 0%,100% { transform: translateY(0px); } 50% { transform: translateY(-8px); } }
        .float-slow { animation: floaty 6s ease-in-out infinite; }

        .reveal-el { opacity: 0; transform: translateY(20px); transition: opacity 0.6s ease, transform 0.6s ease; will-change: opacity, transform; }
        .reveal-in { opacity: 1; transform: translateY(0); }

        @media (prefers-reduced-motion: reduce) {
          .float-slow { animation: none !important; }
          .reveal-el { transition: none !important; opacity: 1 !important; transform: none !important; }
          html { scroll-behavior: auto; }
        }
      `}</style>

      <ScrollProgress />

      {/* Ambient glow — attached in normal flow (not fixed), so it composites
          once instead of being recalculated against the viewport on every
          scroll frame. Radius trimmed down for a lighter GPU cost. */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[420px] bg-cyan-500/10 blur-[100px] pointer-events-none rounded-full" />

      {/* Announcement Bar */}
      <div className="chip border-x-0 border-t-0 text-xs py-2 px-4 text-center text-gray-300 relative z-40 flex items-center justify-center gap-3">
        <span className="flex h-2 w-2 relative">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-400" />
        </span>
        <span>
          🔥 <strong className="font-display">Generative Engine Optimization (GEO)</strong> is live! Scale your brand's AI search visibility today.
        </span>
        <a href="#contact" className="text-cyan-400 font-bold underline hover:text-cyan-300 transition-colors ml-1">Learn More &rarr;</a>
      </div>

      {/* Header */}
      <header className={`sticky top-0 z-50 transition-colors duration-300 ${scrolled ? 'glass-strong' : 'bg-transparent border-b border-transparent'}`}>
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <a href="#home" className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-indigo-600 p-[1.5px] shadow-lg shadow-cyan-500/20 transition-transform group-hover:scale-105">
              <div className="w-full h-full bg-[#090c15] rounded-[10px] flex items-center justify-center font-black text-cyan-400 text-xl tracking-tighter font-display">T</div>
            </div>
            <div>
              <span className="text-xl font-black tracking-tight text-white block leading-none font-display">TCONGS <span className="text-cyan-400">.</span></span>
              <span className="text-[10px] tracking-[0.25em] font-mono text-gray-400 uppercase block mt-1">INFOTECH</span>
            </div>
          </a>

          <nav className="hidden lg:flex items-center gap-8 text-sm font-medium text-gray-300">
            <a href="#home" className="hover:text-cyan-400 transition-colors">Home</a>
            <a href="#solutions" className="hover:text-cyan-400 transition-colors">Solutions</a>
            <a href="#estimator" className="hover:text-cyan-400 transition-colors flex items-center gap-1">
              <span>Cost Calculator</span>
              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">NEW</span>
            </a>
            <a href="#portfolio" className="hover:text-cyan-400 transition-colors">Work</a>
            <a href="#process" className="hover:text-cyan-400 transition-colors">Process</a>
            <a href="#faq" className="hover:text-cyan-400 transition-colors">FAQ</a>
          </nav>

          <div className="hidden lg:flex items-center gap-4">
            <button onClick={() => setConsultModalOpen(true)} className="shine-btn px-5 py-2.5 rounded-full text-xs font-bold tracking-wider uppercase text-cyan-400 chip hover:bg-cyan-500/10 transition-colors">
              Book Strategy Call
            </button>
            <a href="#contact" className="shine-btn px-6 py-2.5 rounded-full text-xs font-bold tracking-wider uppercase text-black bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500 hover:brightness-110 transition-all shadow-lg shadow-cyan-500/20 hover:scale-105">
              Start Project 🚀
            </a>
          </div>

          <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="lg:hidden p-2.5 rounded-xl chip text-gray-300 hover:text-white">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {mobileMenuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden glass-strong border-t-0 px-6 py-6 space-y-4">
            <a href="#home" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-gray-300 hover:text-cyan-400">Home</a>
            <a href="#solutions" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-gray-300 hover:text-cyan-400">Solutions</a>
            <a href="#estimator" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-cyan-400">Project Cost Estimator</a>
            <a href="#portfolio" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-gray-300 hover:text-cyan-400">Portfolio Work</a>
            <a href="#process" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-gray-300 hover:text-cyan-400">Process</a>
            <a href="#faq" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-gray-300 hover:text-cyan-400">FAQ</a>
            <div className="pt-2 space-y-2">
              <button onClick={() => { setMobileMenuOpen(false); setConsultModalOpen(true); }} className="w-full py-3 rounded-xl text-xs font-bold uppercase chip text-cyan-300">Book Strategy Call</button>
              <a href="#contact" onClick={() => setMobileMenuOpen(false)} className="block text-center py-3 rounded-xl text-xs font-bold uppercase text-black bg-cyan-400">Start Project 🚀</a>
            </div>
          </div>
        )}
      </header>

      {/* HERO */}
      <section id="home" className="relative pt-12 md:pt-20 pb-20 px-6 max-w-7xl mx-auto z-10 overflow-hidden">
        <GlassField />

        <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6 text-left">
            <div className="inline-flex items-center gap-3 px-4 py-2 rounded-full chip text-xs font-mono text-cyan-300">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              <span>8+ YEARS OF DIGITAL ENGINEERING EXCELLENCE</span>
            </div>

            <h1 className="font-display text-4xl sm:text-6xl lg:text-7xl font-bold text-white tracking-tight leading-[1.08]">
              ARCHITECTING{' '}
              <span className="bg-gradient-to-r from-cyan-400 via-sky-300 to-indigo-400 bg-clip-text text-transparent">HIGH-IMPACT</span>{' '}
              DIGITAL PRODUCTS
            </h1>

            <p className="text-gray-300 text-base sm:text-lg max-w-2xl leading-relaxed">
              We empower ambitious enterprises and scaling startups with custom{' '}
              <strong className="text-white">Web Apps, SaaS Platforms, Headless E-Commerce & AI Generative Engine Optimization (GEO)</strong>.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <a href="#contact" className="shine-btn px-8 py-4 rounded-2xl text-xs font-bold uppercase tracking-wider text-black bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500 hover:brightness-110 transition-all shadow-xl shadow-cyan-500/25 hover:scale-105">
                Get Free Technical Proposal
              </a>
              <a href="#estimator" className="shine-btn px-8 py-4 rounded-2xl text-xs font-bold uppercase tracking-wider text-gray-200 hover:text-white chip hover:bg-white/10 transition-colors flex items-center gap-2">
                <span>Calculate Project Cost</span>
                <span className="text-cyan-400">&rarr;</span>
              </a>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-8 border-t border-white/10">
              {[['250+', 'Projects Delivered', 'text-white'], ['99.4%', 'Client Retention Rate', 'text-cyan-400'], ['15+', 'Countries Served', 'text-white'], ['8+ Yrs', 'Proven Expertise', 'text-cyan-400']].map(([num, label, color], i) => (
                <div key={i} className="glass-spot chip p-3 rounded-xl transition-transform hover:-translate-y-1" onMouseMove={spot}>
                  <div className={`text-2xl lg:text-3xl font-black font-mono ${color}`}>{num}</div>
                  <div className="text-[11px] text-gray-400 font-medium">{label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 relative float-slow">
            <div className="glass-strong relative rounded-2xl overflow-hidden shadow-2xl">
              <div className="px-4 py-3 bg-white/[0.03] border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-red-500/80" />
                  <span className="w-3 h-3 rounded-full bg-yellow-500/80" />
                  <span className="w-3 h-3 rounded-full bg-green-500/80" />
                </div>
                <span className="text-[11px] font-mono text-gray-400">tcongs-architecture-v3.2.ts</span>
                <span className="px-2 py-0.5 rounded text-[9px] font-mono bg-cyan-950/60 text-cyan-400 border border-cyan-800">ONLINE</span>
              </div>

              <div className="p-6 font-mono text-xs space-y-4 text-gray-300">
                <div className="text-cyan-400">// Tcongs Engineering Stack & Performance Status</div>
                <div className="p-3 rounded-lg bg-black/30 border border-white/5 space-y-1">
                  <span className="text-purple-400">const</span> <span className="text-yellow-300">stack</span> = &#123;
                  <div className="pl-4 text-emerald-400">frontend: <span className="text-gray-200">"React.js / Next.js 15"</span>,</div>
                  <div className="pl-4 text-emerald-400">backend: <span className="text-gray-200">"Node.js / Laravel / Python"</span>,</div>
                  <div className="pl-4 text-emerald-400">database: <span className="text-gray-200">"PostgreSQL & Redis Cache"</span>,</div>
                  <div className="pl-4 text-emerald-400">optimization: <span className="text-gray-200">"Generative AI (GEO) & SEO"</span></div>
                  &#125;;
                </div>
                <div className="space-y-2 pt-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-gray-400">PageLoad Speed (Lighthouse):</span>
                    <span className="text-emerald-400 font-bold">99/100</span>
                  </div>
                  <div className="w-full bg-white/5 rounded-full h-1.5 overflow-hidden"><div className="bg-emerald-400 h-full w-[99%]" /></div>
                  <div className="flex justify-between text-[11px] pt-1">
                    <span className="text-gray-400">Security Encryption Grade:</span>
                    <span className="text-cyan-400 font-bold">A+ Enterprise</span>
                  </div>
                  <div className="w-full bg-white/5 rounded-full h-1.5 overflow-hidden"><div className="bg-cyan-400 h-full w-[96%]" /></div>
                </div>
                <div className="p-3 rounded-xl chip flex items-center justify-between text-[11px] text-cyan-300">
                  <span>⚡ Systems Active & Ready for Integration</span>
                  <span className="animate-ping font-bold">●</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SOLUTIONS */}
      <section id="solutions" className="py-20 border-t border-b border-white/10 relative z-10">
        <div className="max-w-7xl mx-auto px-6">
          <Reveal className="text-center max-w-2xl mx-auto mb-14 space-y-3">
            <span className="text-xs font-mono font-bold text-cyan-400 tracking-widest uppercase chip px-3.5 py-1.5 rounded-full inline-block">OUR CORE COMPETENCIES</span>
            <h2 className="font-display text-3xl md:text-5xl font-bold text-white tracking-tight">Comprehensive Digital Engineering</h2>
            <p className="text-gray-400 text-sm">Click through our specialized solutions engineered for scalable market success.</p>
          </Reveal>

          <Reveal className="flex flex-wrap justify-center gap-3 mb-12" delay={80}>
            {Object.keys(servicesData).map((key) => (
              <button key={key} onClick={() => setActiveTab(key)} className={`px-5 py-3 rounded-2xl text-xs font-bold tracking-wider uppercase transition-colors duration-200 flex items-center gap-2 ${activeTab === key ? 'bg-cyan-400 text-black shadow-lg shadow-cyan-400/30' : 'chip text-gray-300 hover:text-white hover:bg-white/10'}`}>
                <span>{servicesData[key].icon}</span>
                <span>{servicesData[key].title}</span>
              </button>
            ))}
          </Reveal>

          <div onMouseMove={spot} className="glass-spot glass-strong rounded-3xl p-8 md:p-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center relative overflow-hidden">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-bold text-cyan-400 chip">{servicesData[activeTab].badge}</div>
              <h3 className="font-display text-2xl md:text-4xl font-bold text-white flex items-center gap-3">
                <span>{servicesData[activeTab].icon}</span>
                <span>{servicesData[activeTab].title}</span>
              </h3>
              <p className="text-gray-300 text-base leading-relaxed">{servicesData[activeTab].tagline}</p>
              <div className="space-y-3 pt-2">
                {servicesData[activeTab].features.map((feat, idx) => (
                  <div key={idx} className="flex items-center gap-3 text-sm text-gray-200">
                    <span className="w-5 h-5 rounded-full bg-cyan-400/20 text-cyan-400 flex items-center justify-center font-bold text-xs flex-shrink-0">✓</span>
                    <span>{feat}</span>
                  </div>
                ))}
              </div>
              <div className="pt-4 border-t border-white/10">
                <span className="text-xs font-mono text-gray-400 block mb-2">Technologies & Tooling:</span>
                <div className="flex flex-wrap gap-2">
                  {servicesData[activeTab].techs.map((tech, idx) => (
                    <span key={idx} className="px-3 py-1 rounded-lg text-xs font-mono chip text-cyan-300">{tech}</span>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 glass rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between text-xs font-mono text-gray-400 border-b border-white/10 pb-3">
                <span>DELIVERABLE SPECIFICATION</span>
                <span className="text-cyan-400">READY TO EXECUTE</span>
              </div>
              <div className="space-y-3">
                {[['Code Standards', 'Strict TypeScript / Modular'], ['Security Audit', 'OWASP Top 10 Compliant'], ['Performance Guarantee', '> 95 Core Web Vitals']].map(([label, val], i) => (
                  <div key={i} className="p-3 rounded-xl bg-white/[0.03] border border-white/5 flex items-center justify-between">
                    <span className="text-xs text-gray-300">{label}</span>
                    <span className="text-xs font-mono text-emerald-400">{val}</span>
                  </div>
                ))}
              </div>
              <a href="#contact" className="shine-btn w-full mt-4 py-3.5 rounded-xl text-xs font-bold uppercase tracking-wider text-black bg-cyan-400 hover:bg-cyan-300 text-center block transition-colors">
                Inquire For {servicesData[activeTab].title}
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ESTIMATOR */}
      <section id="estimator" className="py-20 max-w-7xl mx-auto px-6 relative z-10">
        <Reveal className="text-center max-w-2xl mx-auto mb-14 space-y-3">
          <span className="text-xs font-mono font-bold text-cyan-400 tracking-widest uppercase chip px-3.5 py-1.5 rounded-full inline-block">TRANSPARENT PRICING CALCULATOR</span>
          <h2 className="font-display text-3xl md:text-5xl font-bold text-white tracking-tight">Estimate Your Project Investment</h2>
          <p className="text-gray-400 text-sm">Select your requirements below to calculate an instant estimated timeline and budget range.</p>
        </Reveal>

        <Reveal className="grid grid-cols-1 lg:grid-cols-12 gap-10 glass-strong rounded-3xl p-8 md:p-10" delay={80}>
          <div className="lg:col-span-8 space-y-8">
            <div>
              <label className="block text-xs font-mono text-cyan-400 uppercase tracking-wider mb-3">1. Select Project Type</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[{ id: 'web', label: 'Web / SaaS App' }, { id: 'software', label: 'Custom ERP / CRM' }, { id: 'ecommerce', label: 'E-Commerce Store' }, { id: 'marketing', label: 'GEO & Marketing' }].map((type) => (
                  <button key={type.id} onClick={() => setEstimatorType(type.id)} className={`p-3.5 rounded-xl text-xs font-bold transition-colors border text-left ${estimatorType === type.id ? 'bg-cyan-400 text-black border-cyan-400 shadow-md shadow-cyan-400/20' : 'bg-white/5 text-gray-300 border-white/5 hover:border-white/20'}`}>
                    {type.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono text-cyan-400 uppercase tracking-wider mb-3">2. Project Scope & Scale</label>
              <div className="grid grid-cols-3 gap-3">
                {[{ id: 'small', label: 'MVP / Essential', desc: 'Core feature set' }, { id: 'medium', label: 'Growth Scale', desc: 'Advanced features' }, { id: 'enterprise', label: 'Enterprise Grade', desc: 'Full custom ecosystem' }].map((scope) => (
                  <button key={scope.id} onClick={() => setEstimatorScope(scope.id)} className={`p-3.5 rounded-xl text-xs font-bold transition-colors border text-left ${estimatorScope === scope.id ? 'bg-cyan-400 text-black border-cyan-400 shadow-md shadow-cyan-400/20' : 'bg-white/5 text-gray-300 border-white/5 hover:border-white/20'}`}>
                    <div>{scope.label}</div>
                    <div className={`text-[10px] font-normal mt-1 ${estimatorScope === scope.id ? 'text-gray-900' : 'text-gray-400'}`}>{scope.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono text-cyan-400 uppercase tracking-wider mb-3">3. Key Features Needed</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[{ id: 'auth', label: 'User Auth & Roles' }, { id: 'database', label: 'Custom Database & API' }, { id: 'payment', label: 'Payment Gateway Integration' }, { id: 'geo', label: 'AI GEO Optimization' }, { id: 'mobile', label: 'Responsive / Mobile PWA' }, { id: 'admin', label: 'Admin Dashboard' }].map((feat) => (
                  <button key={feat.id} onClick={() => toggleFeature(feat.id)} className={`p-3 rounded-xl text-xs font-medium transition-colors border flex items-center justify-between ${selectedFeatures.includes(feat.id) ? 'bg-cyan-950/60 text-cyan-300 border-cyan-500/60' : 'bg-white/5 text-gray-400 border-white/5 hover:border-white/10'}`}>
                    <span>{feat.label}</span>
                    <span className="font-bold">{selectedFeatures.includes(feat.id) ? '✓' : '+'}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono text-cyan-400 uppercase tracking-wider mb-3">4. Timeline Urgency</label>
              <div className="grid grid-cols-2 gap-3">
                <button onClick={() => setEstimatorSpeed('standard')} className={`p-3 rounded-xl text-xs font-bold border text-left ${estimatorSpeed === 'standard' ? 'bg-cyan-400 text-black border-cyan-400' : 'bg-white/5 text-gray-300 border-white/5'}`}>Standard Delivery (4 - 8 Weeks)</button>
                <button onClick={() => setEstimatorSpeed('express')} className={`p-3 rounded-xl text-xs font-bold border text-left ${estimatorSpeed === 'express' ? 'bg-cyan-400 text-black border-cyan-400' : 'bg-white/5 text-gray-300 border-white/5'}`}>Express Sprint (2 - 4 Weeks)</button>
              </div>
            </div>
          </div>

          <div onMouseMove={spot} className="glass-spot lg:col-span-4 glass rounded-2xl p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <span className="text-xs font-mono text-cyan-400 uppercase tracking-widest block">ESTIMATED SUMMARY</span>
              <div className="py-4 border-b border-white/10">
                <div className="text-xs text-gray-400">Estimated Investment Range:</div>
                <div className="text-3xl font-black font-mono text-white mt-1">${calculateEstimate().min.toLocaleString()} - ${calculateEstimate().max.toLocaleString()}</div>
                <div className="text-[10px] text-cyan-400 mt-1 font-mono">*Fixed-price proposal issued after discovery</div>
              </div>
              <div className="space-y-2 text-xs text-gray-300">
                <div className="flex justify-between"><span className="text-gray-400">Project Category:</span><span className="font-bold capitalize">{estimatorType}</span></div>
                <div className="flex justify-between"><span className="text-gray-400">Selected Features:</span><span className="font-bold">{selectedFeatures.length} Modules</span></div>
                <div className="flex justify-between"><span className="text-gray-400">Code Quality Guarantee:</span><span className="text-emerald-400 font-bold">Included</span></div>
              </div>
            </div>
            <div className="space-y-3">
              <a href="#contact" className="shine-btn w-full py-4 rounded-xl text-xs font-bold uppercase tracking-wider text-black bg-gradient-to-r from-cyan-400 to-blue-500 hover:brightness-110 block text-center shadow-lg shadow-cyan-500/20">Lock In This Estimate &rarr;</a>
              <p className="text-[10px] text-gray-500 text-center">No obligation. We reply with a detailed proposal within 24 hours.</p>
            </div>
          </div>
        </Reveal>
      </section>

      {/* PORTFOLIO */}
      <section id="portfolio" className="py-20 border-t border-b border-white/10 relative z-10">
        <div className="max-w-7xl mx-auto px-6">
          <Reveal className="text-center max-w-2xl mx-auto mb-14 space-y-3">
            <span className="text-xs font-mono font-bold text-cyan-400 tracking-widest uppercase chip px-3.5 py-1.5 rounded-full inline-block">PROVEN RESULTS</span>
            <h2 className="font-display text-3xl md:text-5xl font-bold text-white tracking-tight">Featured Success Stories</h2>
            <p className="text-gray-400 text-sm">Explore how our digital architecture drove real business growth for partners globally.</p>
          </Reveal>

          <Reveal className="flex flex-wrap justify-center gap-2 mb-10" delay={80}>
            {[{ id: 'all', label: 'All Projects' }, { id: 'web', label: 'Web & SaaS' }, { id: 'ecommerce', label: 'E-Commerce' }, { id: 'software', label: 'Software ERP' }, { id: 'marketing', label: 'GEO & Marketing' }].map((cat) => (
              <button key={cat.id} onClick={() => setPortfolioCategory(cat.id)} className={`px-4 py-2 rounded-xl text-xs font-bold uppercase transition-colors ${portfolioCategory === cat.id ? 'bg-cyan-400 text-black font-bold' : 'chip text-gray-400 hover:text-white'}`}>
                {cat.label}
              </button>
            ))}
          </Reveal>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {filteredPortfolio.map((item, i) => (
              <Reveal key={item.id} delay={i * 70}>
                <div onMouseMove={spot} className="glass-spot group glass rounded-3xl overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:border-cyan-500/40">
                  <div className={`h-48 bg-gradient-to-br ${item.imageBg} p-6 flex flex-col justify-between relative overflow-hidden`}>
                    <div className="flex items-center justify-between z-10">
                      <span className="px-3 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider chip text-cyan-300">{item.category}</span>
                      <span className="px-3 py-1 rounded-full text-xs font-mono font-bold bg-cyan-400 text-black shadow-lg">{item.metrics}</span>
                    </div>
                    <h3 className="font-display text-2xl font-bold text-white z-10 group-hover:text-cyan-300 transition-colors">{item.title}</h3>
                  </div>
                  <div className="p-6 space-y-4">
                    <p className="text-gray-300 text-sm leading-relaxed">{item.desc}</p>
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-white/5">
                      {item.tech.map((t, idx) => <span key={idx} className="px-2.5 py-1 rounded-md text-[11px] font-mono bg-white/5 text-gray-400">{t}</span>)}
                    </div>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* PROCESS */}
      <section id="process" className="py-20 max-w-7xl mx-auto px-6 relative z-10">
        <Reveal className="text-center max-w-2xl mx-auto mb-14 space-y-3">
          <span className="text-xs font-mono font-bold text-cyan-400 tracking-widest uppercase chip px-3.5 py-1.5 rounded-full inline-block">AGILE METHODOLOGY</span>
          <h2 className="font-display text-3xl md:text-5xl font-bold text-white tracking-tight">How We Execute Projects</h2>
          <p className="text-gray-400 text-sm">A structured 4-step engineering workflow engineered to deliver predictable, bug-free results on schedule.</p>
        </Reveal>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {processSteps.map((step, idx) => (
            <Reveal key={idx} delay={idx * 80}>
              <div onClick={() => setActiveProcess(idx)} onMouseMove={spot} className={`glass-spot p-6 rounded-3xl border cursor-pointer transition-colors duration-200 relative h-full ${activeProcess === idx ? 'glass-strong border-cyan-400' : 'glass hover:border-white/20'}`}>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-2xl font-black font-mono text-cyan-400">{step.num}</span>
                  <span className="text-[10px] font-mono text-gray-500 uppercase">STEP {idx + 1}</span>
                </div>
                <h3 className="font-display text-lg font-bold text-white mb-1">{step.title}</h3>
                <p className="text-xs text-cyan-300 font-mono mb-3">{step.subtitle}</p>
                <p className="text-gray-300 text-xs leading-relaxed mb-4">{step.desc}</p>
                <div className="pt-3 border-t border-white/10 text-[11px] font-mono text-gray-400">
                  <span className="text-cyan-400 block mb-1">Key Deliverable:</span>
                  <span>{step.deliverable}</span>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-20 border-t border-b border-white/10 relative z-10">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            <Reveal className="lg:col-span-5 space-y-6">
              <span className="text-xs font-mono font-bold text-cyan-400 tracking-widest uppercase chip px-3.5 py-1.5 rounded-full inline-block">CLEAR ANSWERS</span>
              <h2 className="font-display text-3xl md:text-5xl font-bold text-white leading-tight">Frequently Asked Questions</h2>
              <p className="text-gray-300 text-sm leading-relaxed">Everything you need to know about partnering with Tcongs Infotech for web, software, and marketing solutions.</p>
              <div className="relative">
                <input type="text" placeholder="Search questions (e.g. GEO, timeline, price)..." value={faqSearch} onChange={(e) => setFaqSearch(e.target.value)} className="w-full glass rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-400 transition-colors" />
                <span className="absolute right-4 top-3.5 text-gray-500 text-sm">🔍</span>
              </div>
              <div onMouseMove={spot} className="glass-spot p-6 rounded-2xl glass space-y-3">
                <h4 className="text-white font-bold text-sm">Have a custom question?</h4>
                <p className="text-gray-400 text-xs">Our engineering lead can answer technical queries directly.</p>
                <button onClick={() => setConsultModalOpen(true)} className="text-xs font-bold uppercase text-cyan-400 hover:text-cyan-300 block pt-1">Book 15-Min Discovery Call &rarr;</button>
              </div>
            </Reveal>

            <div className="lg:col-span-7 space-y-4">
              {filteredFaqs.length === 0 ? (
                <div className="p-8 text-center glass rounded-2xl text-gray-400 text-sm">No matching questions found. Try searching another keyword!</div>
              ) : (
                filteredFaqs.map((faq, idx) => (
                  <Reveal key={idx} delay={idx * 50}>
                    <div className="glass rounded-2xl overflow-hidden">
                      <button onClick={() => setOpenFaq(openFaq === idx ? null : idx)} className="w-full flex items-center justify-between p-6 text-left font-bold text-white hover:text-cyan-300 transition-colors gap-4">
                        <span className="text-sm md:text-base">{faq.q}</span>
                        <span className={`text-cyan-400 font-mono text-xl transition-transform duration-300 ${openFaq === idx ? 'rotate-180' : ''}`}>{openFaq === idx ? '−' : '+'}</span>
                      </button>
                      {openFaq === idx && <div className="px-6 pb-6 text-gray-300 text-sm border-t border-white/5 pt-4 leading-relaxed">{faq.a}</div>}
                    </div>
                  </Reveal>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* CONTACT */}
      <section id="contact" className="py-20 max-w-7xl mx-auto px-6 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <Reveal className="lg:col-span-5 space-y-6">
            <span className="text-xs font-mono font-bold text-cyan-400 tracking-widest uppercase chip px-3.5 py-1.5 rounded-full inline-block">LET'S BUILD TOGETHER</span>
            <h2 className="font-display text-3xl md:text-5xl font-bold text-white leading-tight">Ready to Scale Your Digital Infrastructure?</h2>
            <p className="text-gray-300 text-sm leading-relaxed">Fill out the form to request a technical review, roadmap session, and transparent proposal from our team.</p>
            <div className="space-y-4 pt-2">
              <div className="flex items-start gap-4 p-4 rounded-xl glass">
                <span className="text-xl">⚡</span>
                <div><h5 className="text-white font-bold text-sm">24-Hour Response Guarantee</h5><p className="text-gray-400 text-xs mt-0.5">We respond with actionable project feedback within one business day.</p></div>
              </div>
              <div className="flex items-start gap-4 p-4 rounded-xl glass">
                <span className="text-xl">🛡️</span>
                <div><h5 className="text-white font-bold text-sm">NDA & Source Code Ownership</h5><p className="text-gray-400 text-xs mt-0.5">You retain 100% IP rights and source code ownership upon delivery.</p></div>
              </div>
            </div>
          </Reveal>

          <Reveal delay={100} className="lg:col-span-7">
            <div onMouseMove={spot} className="glass-spot glass-strong rounded-3xl p-8 md:p-10">
              {formSubmitted ? (
                <div className="text-center py-12 space-y-4">
                  <div className="w-16 h-16 rounded-full bg-cyan-400/20 text-cyan-400 border border-cyan-400 flex items-center justify-center font-bold text-2xl mx-auto">✓</div>
                  <h3 className="font-display text-2xl font-bold text-white">Proposal Request Received!</h3>
                  <p className="text-gray-300 text-sm max-w-md mx-auto">Thank you for contacting Tcongs Infotech. An engineering representative will review your request and get in touch shortly.</p>
                  <button onClick={() => setFormSubmitted(false)} className="px-6 py-2.5 rounded-xl text-xs font-bold uppercase bg-white/10 text-white hover:bg-white/20">Send Another Inquiry</button>
                </div>
              ) : (
                <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); setFormSubmitted(true); }}>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-xs font-mono text-gray-300 uppercase mb-2">Your Name *</label>
                      <input type="text" placeholder="Rahul Sharma" className="w-full bg-[#05070f]/60 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-400" required />
                    </div>
                    <div>
                      <label className="block text-xs font-mono text-gray-300 uppercase mb-2">Work Email *</label>
                      <input type="email" placeholder="rahul@company.com" className="w-full bg-[#05070f]/60 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-400" required />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-xs font-mono text-gray-300 uppercase mb-2">Phone / WhatsApp *</label>
                      <input type="tel" placeholder="+91 98765 43210" className="w-full bg-[#05070f]/60 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-400" required />
                    </div>
                    <div>
                      <label className="block text-xs font-mono text-gray-300 uppercase mb-2">Service Required</label>
                      <select className="w-full bg-[#05070f]/60 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-400">
                        <option>Web / SaaS Development</option>
                        <option>Custom ERP / Software</option>
                        <option>E-Commerce Store</option>
                        <option>Generative Engine Optimization (GEO)</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-mono text-gray-300 uppercase mb-2">Project Brief & Goals *</label>
                    <textarea rows="4" placeholder="Tell us about your project requirements, target timeline, or tech stack requirements..." className="w-full bg-[#05070f]/60 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-400 resize-none" required />
                  </div>
                  <button type="submit" className="shine-btn w-full py-4 rounded-xl text-xs font-bold uppercase tracking-wider text-black bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500 hover:brightness-110 shadow-lg shadow-cyan-500/20">Submit Proposal Request 🚀</button>
                </form>
              )}
            </div>
          </Reveal>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-white/10 pt-16 pb-12 relative z-10">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-white/10">
            <div className="lg:col-span-2 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 p-[1px]">
                  <div className="w-full h-full bg-[#090c15] rounded-[7px] flex items-center justify-center font-bold text-cyan-400 text-sm font-display">T</div>
                </div>
                <span className="text-lg font-black text-white tracking-wider font-display">TCONGS INFOTECH</span>
              </div>
              <p className="text-gray-400 text-sm leading-relaxed max-w-sm">Next-generation digital engineering agency headquartered in Mumbai, India. Delivering robust web apps, custom software, and AI-era GEO marketing globally.</p>
            </div>
            <div>
              <h4 className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-widest mb-4">Quick Links</h4>
              <ul className="space-y-2 text-sm text-gray-400">
                <li><a href="#home" className="hover:text-white">Home</a></li>
                <li><a href="#solutions" className="hover:text-white">Solutions</a></li>
                <li><a href="#estimator" className="hover:text-white">Cost Estimator</a></li>
                <li><a href="#portfolio" className="hover:text-white">Portfolio</a></li>
                <li><a href="#process" className="hover:text-white">Process Workflow</a></li>
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-widest mb-4">Core Services</h4>
              <ul className="space-y-2 text-sm text-gray-400">
                <li><a href="#solutions" className="hover:text-white">React & Next.js Apps</a></li>
                <li><a href="#solutions" className="hover:text-white">Custom ERP Solutions</a></li>
                <li><a href="#solutions" className="hover:text-white">Shopify & Headless E-com</a></li>
                <li><a href="#solutions" className="hover:text-white">AI Search GEO & SEO</a></li>
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-widest mb-4">Connect</h4>
              <p className="text-xs text-gray-400 mb-2">Mumbai, Maharashtra, India</p>
              <p className="text-xs text-cyan-400 font-mono">info@tconginfotech.com</p>
            </div>
          </div>
          <div className="pt-8 flex flex-col md:flex-row items-center justify-between text-xs text-gray-500 gap-4">
            <p>© {new Date().getFullYear()} Tcongs Infotech. All Rights Reserved.</p>
            <p className="font-mono">Engineered for Scalability & Growth.</p>
          </div>
        </div>
      </footer>

      {/* MODAL */}
      {consultModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-strong rounded-3xl max-w-lg w-full p-8 relative shadow-2xl">
            <button onClick={() => setConsultModalOpen(false)} className="absolute top-4 right-4 text-gray-400 hover:text-white text-xl font-bold">✕</button>
            <div className="space-y-4">
              <span className="px-3 py-1 rounded-full text-xs font-mono chip text-cyan-400 inline-block">DIRECT CONSULTATION</span>
              <h3 className="font-display text-2xl font-bold text-white">Book 15-Min Strategy Session</h3>
              <p className="text-xs text-gray-300">Speak directly with an engineering lead to discuss tech stack architecture, timelines, and budget options.</p>
              <form className="space-y-4 pt-2" onSubmit={(e) => { e.preventDefault(); setConsultModalOpen(false); alert("Strategy call requested! We'll confirm via email shortly."); }}>
                <input type="text" placeholder="Your Name" className="w-full bg-[#05070e]/60 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-400" required />
                <input type="email" placeholder="Work Email Address" className="w-full bg-[#05070e]/60 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-400" required />
                <button type="submit" className="shine-btn w-full py-3.5 rounded-xl text-xs font-bold uppercase tracking-wider text-black bg-cyan-400 hover:bg-cyan-300">Confirm Meeting Request 📅</button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}