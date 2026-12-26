// ─────────────────────────────────────────────────────────────────────────────
//  THE ONLY FILE TO EDIT.
//  Add a project, hackathon, certificate or a whole new year below and the book
//  re-paginates itself: table of contents, page count and textures all follow.
//
//  Optional fields you may add to any project / hackathon / certificate:
//    description, stack: [], repoUrl, liveUrl, images: [], certificateUrl
//    line      the one sentence printed on the page (description is for the detail view)
//    crop      { src, focus: [x, y], zoom } what is printed: a part of the first image, or of src
//    featured  gives the project a page of its own
//    story     { intro, art, beats: [{ time, text, art }] } gives it a full spread
// ─────────────────────────────────────────────────────────────────────────────

export const portfolio = {
  tagline: "What am I?",
  name: "Mohith Sai Vulisi",
  role: "Data & AI Developer",
  summary: "I build data dashboards, LLM apps and interactive web interfaces. Looking for an internship in data or AI development.",
  award: { title: "2nd place, ZENITH '26", note: "National-level hackathon, 350 teams", seal: ["2nd", "place"] },
  college: { name: "MLRIT", branch: "CSE (DS)", year: "II-I year" },
  extraRole: "A designer in SCYTE",
  location: "Hyderabad, IN",
  links: {
    github: "https://github.com/mohithvulisi",
    leetcode: "https://leetcode.com/u/FvZpxu9yqi",
    linkedin: "https://linkedin.com/in/mohith-sai-vulisi-692b3a388",
    email: "mailto:vulisimohithsai@gmail.com",
    phone: "9618874569",
    resume: "/Mohith-Sai-Vulisi-Resume.pdf"
  },
  years: [
    {
      label: "1st year",
      arcTitle: "Foundations & Agents",
      projects: [
        {
          title: "IRIS-AI",
          note: "My first AI bot",
          category: "AI & Systems",
          line: "A chatbot that remembers the conversation, reads PDFs and streams its answers.",
          crop: { src: "/assets/projects/iris-welcome.webp", focus: [0.605, 0.5], zoom: 1.9 },
          description: "Multi-turn conversational agent built in Python with persistent JSON context state, intent routing, and streamed LLM responses.",
          stack: ["Python", "NLP", "LLM APIs", "JSON State"],
          repoUrl: "https://github.com/mohithvulisi/IRIS-AI",
          images: [
            "/assets/projects/iris-chat.webp",
            "/assets/projects/iris-welcome.webp"
          ]
        },
        {
          title: "Resume Analyser",
          note: "FastAPI & Llama-3.3",
          category: "AI & Systems",
          line: "Upload a résumé and a job, and it scores how well they match.",
          crop: { focus: [0.5, 0.51], zoom: 2.2 },
          description: "FastAPI service that extracts PDF resume structure with PyPDF and scores role alignment against job specs using Llama-3.3 and LangChain.",
          stack: ["FastAPI", "Groq Llama-3.3", "LangChain", "PyPDF"],
          repoUrl: "https://github.com/mohithvulisi/resume-analyzer",
          images: [
            "/assets/projects/resume-results.webp",
            "/assets/projects/resume-upload.webp"
          ]
        },
        {
          title: "Room Sync App",
          note: "WebRTC Audio Sync",
          category: "Systems & Realtime",
          line: "The same song, on every phone in the room.",
          description: "Plays the same song on every phone in the room. One person hosts, everyone else joins with a code or a QR scan, and the devices talk to each other directly over WebRTC.",
          stack: ["WebRTC", "Node.js", "Capacitor", "P2P Audio"],
          repoUrl: "https://github.com/mohithvulisi/room-sync-app",
          story: {
            intro: "April 2026. One person hosts, everyone joins with a code, and the same song plays on every phone.",
            art: "phones",
            beats: [
              { art: "stuck", text: "YouTube links worked. My own MP3s didn't. The app sent the whole song as one message, and the connection gave up." },
              { art: "pieces", time: "6 April, 10:30 pm", text: "So I cut the song into 16 KB pieces, sent them one by one, and let every phone put them back together." },
              { art: "inline", text: "Once a second, the host says where the song is. Any phone more than a second and a half off jumps back in line." }
            ]
          },
          images: [
            "/assets/projects/roomsync-player.webp",
            "/assets/projects/roomsync-landing.webp"
          ]
        },
        {
          title: "Treeman",
          note: "Ignitia Showcase",
          category: "Full-Stack & AI",
          line: "A job portal for differently-abled people, shown at Ignitia Tech Fest.",
          description: "Accessible job-matching and professional networking portal built with React, Node.js, and Gemini AI for MLRIT Ignitia.",
          stack: ["Google Gemini API", "React", "Node.js", "AI Studio"],
          repoUrl: "https://github.com/mohithvulisi/treeman-ignitia"
        }
      ]
    },
    {
      label: "2nd year",
      arcTitle: "Data, ML & Interfaces",
      projects: [
        {
          title: "Kavach",
          note: "2nd place, ZENITH '26",
          category: "Data & Security",
          line: "One question, three people, three different answers. It hides personal data in a bank's database by who is asking.",
          description: "Role-based data masking proxy for banks, built by a team of four. It finds personal data on its own and masks every answer by role. I worked on the web console's design and frontend, and on testing the masking.",
          stack: ["Python", "FastAPI", "React", "TypeScript", "PostgreSQL", "MySQL"],
          repoUrl: "https://github.com/mohithvulisi/kavach",
          story: {
            intro: "December 2026. A bank's staff can see far more than their job needs. Four of us had 36 hours to fix that.",
            art: "badges",
            beats: [
              { art: "console", text: "I worked on the console's design and frontend: one customer, three badges, side by side. Then I tested ways around the masking." },
              { art: "leak", time: "Friday, 12:39 pm", text: "We attacked our own live server. Three exclamation marks were enough to unmask “Harish!!!”." },
              { art: "insiders", time: "Friday, 7:12 pm", text: "The jury asked about staff who use the systems all day. So Tellers and Branch Managers got badges too." },
              { art: "guess", time: "Saturday, 1 am", text: "A query could try every PAN number until one matched. We closed that too, and took second of 350 teams." }
            ]
          },
          images: [
            "/assets/projects/kavach-compare.webp",
            "/assets/projects/kavach-catalog.webp"
          ]
        },
        {
          title: "Student Performance Dashboard",
          note: "STAR98 Dataset EDA",
          category: "Data & ML",
          line: "What moves test scores in 300+ California school districts, in charts you can filter.",
          crop: { focus: [0.57, 0.5], zoom: 1.5 },
          description: "Streamlit app for exploring California STAR98 data: pupil-teacher ratios, funding variance, and cohort outcomes across 300+ districts.",
          stack: ["Python", "Pandas", "Plotly", "Streamlit"],
          repoUrl: "https://github.com/mohithvulisi/star98-student-performance-dashboard",
          liveUrl: "https://star98-student-performance-dashboard-ljrvxssrzt3kc5s687dkvb.streamlit.app/",
          images: [
            "/assets/projects/star98-dashboard.webp"
          ]
        },
        {
          title: "Placement Analysis Dashboard",
          note: "SQL Query Lab",
          category: "Data & ML",
          line: "Who gets placed, and why. Includes a page where you can write your own SQL.",
          crop: { src: "/assets/projects/placement-sql-lab.webp", focus: [0.45, 0.6], zoom: 1.5 },
          description: "Placement data dashboard built with SQLite and Streamlit, with a SQL query page for exploring branch trends and offer distributions.",
          stack: ["Python", "SQL", "Streamlit", "SQLite", "Plotly"],
          repoUrl: "https://github.com/mohithvulisi/placement-analytics-dashboard",
          liveUrl: "https://placement-analytics-dashboard-iqprhtyb5rtsczuqxbq43x.streamlit.app/",
          images: [
            "/assets/projects/placement-overview.webp",
            "/assets/projects/placement-sql-lab.webp"
          ]
        },
        {
          title: "Score Predictor",
          note: "Deployed ML Web App",
          category: "Data & ML",
          line: "Guesses an exam score from study hours and attendance.",
          crop: { src: "/assets/projects/predictor-features.webp", focus: [0.62, 0.74], zoom: 1.4 },
          description: "Live Scikit-Learn multivariate regression app estimating exam outcomes from study hours and attendance logs.",
          stack: ["Scikit-Learn", "Streamlit", "Pandas", "NumPy"],
          repoUrl: "https://github.com/mohithvulisi/student-score-predictor",
          liveUrl: "https://student-score-predictor-spys6shfzupqxkqducitzs.streamlit.app/",
          images: [
            "/assets/projects/predictor-train.webp",
            "/assets/projects/predictor-features.webp"
          ]
        },
        {
          title: "Zoet-Plus",
          note: "WebRTC Video Rooms",
          category: "Systems & Realtime",
          line: "Video study rooms that notice when you look away.",
          crop: { src: "/assets/projects/zoet-landing.webp", focus: [0.33, 0.33], zoom: 1.65 },
          description: "Virtual study rooms pairing Streamlit WebRTC video streams, PostgreSQL persistence, and OpenCV gaze-focus tracking.",
          stack: ["Streamlit", "WebRTC", "PostgreSQL", "SQLAlchemy", "OpenCV"],
          repoUrl: "https://github.com/mohithvulisi/zoet-plus",
          images: [
            "/assets/projects/zoet-room.webp",
            "/assets/projects/zoet-landing.webp"
          ]
        },
        {
          title: "IoT Tracker",
          note: "Hardware Scroll Teardown",
          category: "Interfaces",
          line: "A location tracker that comes apart as you scroll.",
          crop: { focus: [0.47, 0.62], zoom: 1.2 },
          description: "A location tracker that comes apart as you scroll, drawn with HTML5 Canvas image sequences.",
          stack: ["JavaScript", "HTML5 Canvas", "CSS3", "Scroll FX"],
          repoUrl: "https://github.com/mohithvulisi/lot-tracker",
          liveUrl: "https://lot-tracker-five.vercel.app",
          images: [
            "/assets/projects/lot-teardown.webp",
            "/assets/projects/lot-hero.webp"
          ]
        },
        {
          title: "Chimtu",
          note: "3D desktop pet",
          category: "Interfaces",
          line: "A gym bro who lives on my desktop.",
          description: "A 3D desktop pet built with Electron and Three.js. He stays on top of your screen, obeys gravity, climbs your open windows and works out. Everything runs on your own computer.",
          stack: ["Electron", "Three.js", "WebGL", "Node.js"],
          repoUrl: "https://github.com/mohithvulisi/chimtu",
          story: {
            intro: "He started at a Codex workshop in the Sattva building, HITEC City: a gym bro who lives on my desktop.",
            art: "chimtu-lift",
            beats: [
              { art: "chimtu-drop", time: "Sunday, 11:50 pm", text: "That night I gave him gravity. Pick him up, let go, and he lands with a thud." },
              { art: "chimtu-climb", text: "He finds my open windows and climbs them. After a few seconds up there, he jumps off." },
              { art: "clutter", time: "Monday, 1:02 pm", text: "Then I got carried away. Timers, tasks, notes, a dashboard, an AI agent." },
              { art: "chimtu-sit", time: "Monday, 1:35 pm", text: "33 minutes later I took it all out. 8,508 lines, gone. Only the pet stayed." }
            ]
          },
          images: [
            "/assets/projects/chimtu-desktop-menu.webp",
            "/assets/projects/chimtu-states.webp"
          ]
        }
      ]
    }
  ],
  hackathons: [
    {
      name: "ZENITH '26",
      note: "2nd place, ₹75,000 · National level",
      badge: "2nd",
      line: "Four of us, 36 hours, 350 teams. We took second place and ₹75,000.",
      description: "A 36-hour national-level hackathon at MLRIT that drew 350 teams from 144 colleges. Our team of four took second place and ₹75,000 with Kavach, a data masking proxy for banks. Photo: Namasthe Telangana, 20 December 2026.",
      repoUrl: "https://github.com/mohithvulisi/kavach",
      images: ["/assets/hackathons/zenith-2026.webp"]
    },
    { name: "Codex & Agent AI Meetup", note: "HITEC City · Codex, Entire & UiPath Agents" },
    { name: "Zignasa 2K25", note: "Hospital Supplier Agent · AI automation" },
    { name: "Ignitia Tech Fest", note: "Treeman · Featured Showcase" },
    { name: "KL University Hackathon", note: "24h Build Sprint" },
    { name: "Workshop Carnival 2.0", note: "Prototyping & Systems" },
    { name: "Hack2Hire, Malla Reddy", note: "IoT Tracker" }
  ],
  certificates: [
    {
      name: "ZENITH '26 Achievement",
      issuer: "SCOPE Club, MLRIT",
      issued: "Dec 19, 2026",
      certificateUrl: "/assets/certificates/zenith-2026.webp",
      image: "/assets/certificates/zenith-2026.webp"
    },
    {
      name: "Claude 101",
      issuer: "Claude Academy",
      issued: "Nov 22, 2026",
      certificateUrl: "https://academy.claude.com/verify/984c9c9e13bbd29798292dbbe358d4bf",
      image: "/assets/certificates/claude-101.webp"
    },
    {
      name: "Claude Code 101",
      issuer: "Claude Academy",
      issued: "Nov 22, 2026",
      certificateUrl: "https://academy.claude.com/verify/e12e4ecc3ae8d1cb77adf018148a7cd8",
      image: "/assets/certificates/claude-code-101.webp"
    },
    { name: "C Essentials", issuer: "Cisco Networking Academy" },
    { name: "Python Essentials", issuer: "Cisco Networking Academy" },
    { name: "Autodesk Design Completion", issuer: "Autodesk" }
  ],

  media: {
    reel: "/assets/media/reel.mp4",
    photos: {
      prologue: "/assets/photos/pondering.webp",
      portrait: "/assets/photos/portrait.webp",
      foundations: "/assets/hackathons/zenith-2026.webp",
      contact: "/assets/photos/suit.webp",
      closing: "/assets/photos/hyacinth.webp"
    }
  }
};
