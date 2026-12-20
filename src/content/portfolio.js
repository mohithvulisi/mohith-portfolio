// ─────────────────────────────────────────────────────────────────────────────
//  THE ONLY FILE TO EDIT.
//  Add a project, hackathon, certificate or a whole new year below and the book
//  re-paginates itself: table of contents, page count and textures all follow.
//
//  Optional fields you may add to any project / hackathon / certificate:
//    description, stack: [], repoUrl, liveUrl, images: [], certificateUrl, figure
// ─────────────────────────────────────────────────────────────────────────────

export const portfolio = {
  tagline: "What am I?",
  name: "Mohith Sai Vulisi",
  role: "Data & AI Developer",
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
          figure: "iris",
          category: "AI & Systems",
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
          figure: "resume",
          category: "AI & Systems",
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
          figure: "roomsync",
          category: "Systems & Realtime",
          description: "Cross-device synchronized audio rooms over WebRTC data channels with peer chunk streaming and sub-100ms clock drift correction.",
          stack: ["WebRTC", "Node.js", "Capacitor", "P2P Audio"],
          repoUrl: "https://github.com/mohithvulisi/room-sync-app",
          images: [
            "/assets/projects/roomsync-player.webp",
            "/assets/projects/roomsync-landing.webp"
          ]
        },
        {
          title: "Treeman",
          note: "Ignitia Showcase",
          figure: "treeman",
          category: "Full-Stack & AI",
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
          figure: "kavach",
          category: "Data & Security",
          description: "Role-based data masking proxy for banks, built by a team of four. It finds personal data on its own and masks every answer by role. I worked on the web console's design and frontend, and on testing the masking.",
          stack: ["Python", "FastAPI", "React", "TypeScript", "PostgreSQL", "MySQL"],
          repoUrl: "https://github.com/mohithvulisi/kavach",
          images: [
            "/assets/projects/kavach-compare.webp",
            "/assets/projects/kavach-catalog.webp"
          ]
        },
        {
          title: "Student Performance Dashboard",
          note: "STAR98 Dataset EDA",
          figure: "star98",
          category: "Data & ML",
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
          figure: "placement",
          category: "Data & ML",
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
          figure: "predictor",
          category: "Data & ML",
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
          figure: "zoet",
          category: "Systems & Realtime",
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
          figure: "iot",
          category: "Interfaces",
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
          note: "3D Voxel Desktop Pet",
          figure: "chimtu",
          category: "Interfaces",
          description: "Always-on-top 3D voxel desktop pet built with Electron and Three.js that obeys gravity, climbs windows, and cycles gym animations locally.",
          stack: ["Electron", "Three.js", "WebGL", "Node.js"],
          repoUrl: "https://github.com/mohithvulisi/chimtu",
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
