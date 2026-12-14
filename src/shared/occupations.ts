// Field label, saved search term, counterpart used in English or German, filter keywords.
type Occupation = readonly [
  label: string,
  value: string,
  counterpart: string,
  ...keywords: string[],
];

const legacyOccupationGroups: readonly {
  label: string;
  options: readonly Occupation[];
}[] = [
  {
    label: "Software engineering",
    options: [
      [
        "Software engineering",
        "Softwareentwickler",
        "Software Engineer",
        "Software Developer",
        "Programmierer",
      ],
      [
        "Frontend development",
        "Frontend-Entwickler",
        "Frontend Developer",
        "UI Engineer",
        "React",
      ],
      [
        "Backend development",
        "Backend-Entwickler",
        "Backend Developer",
        "Server-side",
      ],
      [
        "Full-stack development",
        "Fullstack-Entwickler",
        "Full Stack Developer",
      ],
      ["Web development", "Webentwickler", "Web Developer"],
      [
        "Mobile development",
        "Mobile-App-Entwickler",
        "Mobile Developer",
        "Android",
        "iOS",
        "Flutter",
      ],
      [
        "Desktop application development",
        "Desktop-Entwickler",
        "Desktop Application Developer",
      ],
      [
        "Embedded software and firmware",
        "Embedded-Software-Entwickler",
        "Embedded Software Engineer",
        "Firmware",
        "Microcontroller",
      ],
      [
        "Systems programming",
        "Systemsoftware-Entwickler",
        "Systems Software Engineer",
        "Kernel",
        "Operating Systems",
      ],
      [
        "Distributed systems",
        "Verteilte Systeme",
        "Distributed Systems Engineer",
      ],
      [
        "APIs and systems integration",
        "Schnittstellenentwicklung",
        "Integration Engineer",
        "API Developer",
        "Middleware",
      ],
      ["Software architecture", "Softwarearchitekt", "Software Architect"],
      [
        "Software testing and quality engineering",
        "Softwaretester",
        "Software Test Engineer",
        "QA",
        "SDET",
        "Testautomatisierung",
      ],
      [
        "Game development",
        "Spieleentwickler",
        "Game Developer",
        "Unity",
        "Unreal",
      ],
      [
        "Computer graphics and rendering",
        "Computergrafik",
        "Graphics Engineer",
        "Rendering",
      ],
      [
        "Enterprise applications",
        "Anwendungsentwickler",
        "Application Developer",
        "Fachinformatiker Anwendungsentwicklung",
        "Business Software",
      ],
      [
        "ERP and SAP development",
        "SAP-Entwickler",
        "SAP Developer",
        "ABAP",
        "ERP",
      ],
    ],
  },
  {
    label: "Data and analytics",
    options: [
      [
        "Data engineering",
        "Data Engineer",
        "Dateningenieur",
        "ETL",
        "ELT",
        "Data Pipelines",
      ],
      [
        "Analytics engineering",
        "Analytics Engineer",
        "Datenmodellierung",
        "dbt",
      ],
      [
        "Data platforms and warehousing",
        "Datenplattform",
        "Data Platform Engineer",
        "Data Warehouse",
        "Lakehouse",
      ],
      [
        "Big data and streaming",
        "Big Data Engineer",
        "Echtzeit-Datenverarbeitung",
        "Kafka",
        "Spark",
        "Flink",
      ],
      [
        "Database engineering",
        "Datenbankentwickler",
        "Database Engineer",
        "Datenbankadministrator",
        "DBA",
        "SQL",
      ],
      ["Data analysis", "Datenanalyst", "Data Analyst"],
      [
        "Business intelligence",
        "BI-Entwickler",
        "Business Intelligence Developer",
        "Power BI",
        "Tableau",
      ],
      [
        "Data science",
        "Data Scientist",
        "Datenwissenschaftler",
        "Statistics",
        "Statistik",
      ],
      [
        "Data quality and governance",
        "Datenqualität",
        "Data Governance",
        "Data Quality",
        "Data Steward",
      ],
      [
        "Geospatial data and GIS",
        "Geoinformatik",
        "GIS Developer",
        "Geospatial Engineer",
      ],
    ],
  },
  {
    label: "AI and computer vision",
    options: [
      [
        "Applied AI engineering",
        "KI-Entwickler",
        "AI Engineer",
        "Künstliche Intelligenz",
      ],
      [
        "Machine learning engineering",
        "Machine Learning Engineer",
        "Machine-Learning-Entwickler",
        "ML",
        "Deep Learning",
      ],
      [
        "Generative AI and LLMs",
        "Generative KI",
        "Generative AI Engineer",
        "LLM",
        "RAG",
      ],
      [
        "Natural language processing",
        "Sprachverarbeitung",
        "NLP Engineer",
        "Computational Linguistics",
      ],
      [
        "Computer vision",
        "Computer Vision Engineer",
        "Bildverarbeitung",
        "Machine Vision",
        "Optical Inspection",
      ],
      [
        "Speech and audio AI",
        "Spracherkennung",
        "Speech AI Engineer",
        "Audio ML",
        "ASR",
      ],
      [
        "Search and recommendations",
        "Empfehlungssysteme",
        "Search Engineer",
        "Information Retrieval",
        "Recommender Systems",
      ],
      [
        "MLOps and model deployment",
        "MLOps Engineer",
        "ML-Plattform",
        "Model Deployment",
        "Model Serving",
      ],
      [
        "AI research",
        "KI-Forschung",
        "AI Research Scientist",
        "Research Engineer",
      ],
    ],
  },
  {
    label: "Robotics and automation",
    options: [
      [
        "Robotics engineering",
        "Robotikingenieur",
        "Robotics Engineer",
        "Robotik",
        "Robotics",
      ],
      [
        "Robotics software and ROS",
        "Robotik-Softwareentwickler",
        "Robotics Software Engineer",
        "ROS",
        "ROS2",
      ],
      [
        "Autonomous systems",
        "Autonome Systeme",
        "Autonomous Systems Engineer",
        "Autonomous Driving",
        "Drones",
        "ADAS",
      ],
      [
        "Robot perception and sensor fusion",
        "Sensorfusion",
        "Perception Engineer",
        "Radar",
        "LiDAR",
      ],
      [
        "SLAM, localization and mapping",
        "Lokalisierung und Kartierung",
        "SLAM Engineer",
        "Navigation",
        "Mapping",
      ],
      [
        "Motion planning and navigation",
        "Bewegungsplanung",
        "Motion Planning Engineer",
        "Path Planning",
        "Trajectory",
      ],
      [
        "Control engineering",
        "Regelungstechnik",
        "Control Systems Engineer",
        "Controls",
      ],
      ["Mechatronics", "Mechatronik", "Mechatronics Engineer"],
      [
        "Industrial automation",
        "Automatisierungstechnik",
        "Automation Engineer",
        "PLC",
        "SPS",
        "SCADA",
      ],
      [
        "Simulation and digital twins",
        "Simulationstechnik",
        "Simulation Engineer",
        "Digital Twin",
        "Gazebo",
      ],
    ],
  },
  {
    label: "Cloud, infrastructure and security",
    options: [
      [
        "Cloud engineering",
        "Cloud-Entwickler",
        "Cloud Engineer",
        "AWS",
        "Azure",
        "GCP",
      ],
      ["DevOps", "DevOps Engineer", "DevOps-Entwickler", "CI/CD"],
      [
        "Platform engineering",
        "Plattform-Entwickler",
        "Platform Engineer",
        "Kubernetes",
      ],
      [
        "Site reliability engineering",
        "Site Reliability Engineer",
        "Zuverlässigkeitstechnik",
        "SRE",
        "Observability",
      ],
      [
        "Infrastructure and systems administration",
        "Systemadministrator",
        "Infrastructure Engineer",
        "Linux",
        "System Engineer",
      ],
      [
        "Build and release engineering",
        "Build- und Release-Management",
        "Build Engineer",
        "Release Engineer",
      ],
      ["Network engineering", "Netzwerktechniker", "Network Engineer"],
      [
        "Cybersecurity engineering",
        "IT-Sicherheit",
        "Security Engineer",
        "Cybersecurity",
        "Informationssicherheit",
      ],
      [
        "Application security",
        "Anwendungssicherheit",
        "Application Security Engineer",
        "AppSec",
      ],
      ["Cloud security", "Cloud-Sicherheit", "Cloud Security Engineer"],
      [
        "IT support and technical operations",
        "IT-Support",
        "IT Support Engineer",
        "Helpdesk",
      ],
    ],
  },
  {
    label: "Related technical fields",
    options: [
      [
        "Research engineering",
        "Wissenschaftlicher Mitarbeiter",
        "Research Engineer",
        "Scientific Software",
        "Forschungssoftware",
      ],
      [
        "Human-computer interaction",
        "Mensch-Computer-Interaktion",
        "Human-Computer Interaction",
        "HCI",
        "UX Engineering",
      ],
      [
        "Solutions and technical consulting",
        "IT-Berater",
        "Solutions Engineer",
        "Solutions Architect",
        "Technical Consulting",
      ],
      ["IT project management", "IT-Projektmanagement", "IT Project Manager"],
    ],
  },
];

export const foldOccupation = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[-–_/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const occupations = legacyOccupationGroups.flatMap(({ options }) => options);
const byTerm = new Map(
  occupations.map((option) => [foldOccupation(option[1]), option]),
);
for (const option of occupations)
  for (const term of [option[0], option[2]])
    if (!byTerm.has(foldOccupation(term)))
      byTerm.set(foldOccupation(term), option);

function defineField(
  id: string,
  label: string,
  hint: string,
  terms: readonly string[],
  legacy: readonly string[] = [],
) {
  return {
    id,
    label,
    hint,
    terms,
    legacy,
    keywords: foldOccupation(
      [
        label,
        hint,
        ...terms,
        ...legacy.flatMap(
          (value) => byTerm.get(foldOccupation(value)) ?? [value],
        ),
      ].join(" "),
    ),
  };
}

const specialtiesByField = [
  {
    id: "software-engineering",
    label: "Software engineering",
    aliases: ["Software and computing"],
    hint: "Frontend, backend, full-stack, mobile, desktop, embedded, enterprise, testing, games and research software.",
    options: [
      defineField(
        "software-engineering",
        "Software engineering",
        "Application development, software design and architecture.",
        [
          "Software engineering",
          "Softwareentwicklung",
          "Software Engineer",
          "Software Developer",
          "Softwareentwickler",
          "Backend-Entwickler",
          "Frontend Developer",
          "Full Stack Developer",
          "Softwarearchitektur",
        ],
        ["Softwareentwickler", "Softwarearchitekt"],
      ),
      defineField(
        "web-engineering",
        "Web engineering",
        "Frontend, backend, full-stack development, APIs and distributed services.",
        [
          "Web development",
          "Webentwicklung",
          "Backend Developer",
          "Frontend-Entwickler",
          "Full Stack Engineer",
          "API development",
          "Webentwickler",
          "Distributed systems",
        ],
        [
          "Frontend-Entwickler",
          "Backend-Entwickler",
          "Fullstack-Entwickler",
          "Webentwickler",
          "Verteilte Systeme",
          "Schnittstellenentwicklung",
        ],
      ),
      defineField(
        "application-development",
        "Application development",
        "Mobile and desktop applications across operating systems.",
        [
          "Application development",
          "Anwendungsentwicklung",
          "Mobile development",
          "App-Entwicklung",
          "Desktop applications",
          "Mobile Developer",
          "Android development",
          "iOS development",
        ],
        ["Mobile-App-Entwickler", "Desktop-Entwickler"],
      ),
      defineField(
        "systems-and-embedded",
        "Systems and embedded software",
        "System software, operating systems, firmware and connected devices.",
        [
          "Embedded systems",
          "Eingebettete Systeme",
          "Firmware",
          "Systemsoftware",
          "Systems Software Engineer",
          "Embedded Software Engineer",
          "Internet of Things",
        ],
        ["Embedded-Software-Entwickler", "Systemsoftware-Entwickler"],
      ),
      defineField(
        "enterprise-software",
        "Enterprise software",
        "Business applications, ERP, SAP and enterprise integration.",
        [
          "Enterprise software",
          "Unternehmenssoftware",
          "ERP",
          "SAP-Entwicklung",
          "Business applications",
          "Anwendungsentwickler",
          "System integration",
        ],
        ["Anwendungsentwickler", "SAP-Entwickler"],
      ),
      defineField(
        "software-quality",
        "Software quality and testing",
        "Quality assurance, test automation and performance testing.",
        [
          "Software testing",
          "Softwaretest",
          "Quality assurance",
          "Testautomatisierung",
          "QA Engineer",
          "Software Tester",
          "Qualitätssicherung Software",
        ],
        ["Softwaretester"],
      ),
      defineField(
        "games-and-graphics",
        "Games and computer graphics",
        "Game development, graphics programming and rendering.",
        [
          "Game development",
          "Spieleentwicklung",
          "Computer graphics",
          "Computergrafik",
          "Game Developer",
          "Graphics programming",
          "Rendering",
        ],
        ["Spieleentwickler", "Computergrafik"],
      ),
      defineField(
        "research-computing",
        "Research and scientific computing",
        "Research software, numerical computing and high-performance computing.",
        [
          "Research software",
          "Forschungssoftware",
          "Scientific computing",
          "Wissenschaftliches Rechnen",
          "Research Engineer",
          "High-performance computing",
          "Forschungsingenieur",
        ],
        ["Wissenschaftlicher Mitarbeiter"],
      ),
    ],
  },
  {
    id: "data-and-analytics",
    label: "Data and analytics",
    hint: "Data engineering, pipelines, databases, warehouses, analytics and business intelligence.",
    options: [
      defineField(
        "data-engineering",
        "Data engineering",
        "Data pipelines, databases, warehouses, streaming and governance.",
        [
          "Data engineering",
          "Datenengineering",
          "Data Engineer",
          "Dateningenieur",
          "Data Platform Engineer",
          "Analytics Engineer",
          "Datenverarbeitung",
          "Data Warehouse",
        ],
        [
          "Data Engineer",
          "Analytics Engineer",
          "Datenplattform",
          "Big Data Engineer",
          "Datenbankentwickler",
          "Datenqualität",
        ],
      ),
      defineField(
        "data-analytics",
        "Data analytics and business intelligence",
        "Analysis, reporting, dashboards and decision support.",
        [
          "Data analytics",
          "Datenanalyse",
          "Business intelligence",
          "Datenanalyst",
          "Data Analyst",
          "BI-Entwicklung",
          "Reporting",
        ],
        ["Datenanalyst", "BI-Entwickler"],
      ),
      defineField(
        "data-science",
        "Data science",
        "Statistics, experimentation, prediction and applied modelling.",
        [
          "Data science",
          "Datenwissenschaft",
          "Data Scientist",
          "Statistische Modellierung",
          "Applied statistics",
          "Predictive analytics",
          "Datenwissenschaftler",
        ],
        ["Data Scientist"],
      ),
      defineField(
        "geospatial-technology",
        "Geospatial technology",
        "Geospatial data, geographic information systems and mapping.",
        [
          "Geospatial",
          "Geoinformatik",
          "GIS",
          "Geodaten",
          "Remote sensing",
          "Fernerkundung",
          "Geospatial Engineer",
        ],
        ["Geoinformatik"],
      ),
    ],
  },
  {
    id: "ai-and-perception",
    label: "AI and perception",
    hint: "Applied AI, machine learning, computer vision, image processing and speech.",
    options: [
      defineField(
        "ai-and-ml",
        "Artificial intelligence and machine learning",
        "Applied AI, model research, generative AI, recommendations and MLOps.",
        [
          "Machine learning",
          "Künstliche Intelligenz",
          "AI Engineer",
          "KI-Entwickler",
          "Generative AI",
          "Generative KI",
          "MLOps",
          "Deep learning",
        ],
        [
          "KI-Entwickler",
          "Machine Learning Engineer",
          "Generative KI",
          "Empfehlungssysteme",
          "MLOps Engineer",
          "KI-Forschung",
        ],
      ),
      defineField(
        "computer-vision",
        "Computer vision",
        "Image and video analysis, visual inspection and imaging.",
        [
          "Computer vision",
          "Bildverarbeitung",
          "Machine vision",
          "Bildanalyse",
          "3D vision",
          "3D-Bildverarbeitung",
          "Computer Vision Engineer",
          "Optische Inspektion",
          "Visual perception",
        ],
        ["Computer Vision Engineer"],
      ),
      defineField(
        "language-and-speech",
        "Language and speech technology",
        "Natural language processing, speech recognition and audio AI.",
        [
          "Natural language processing",
          "Sprachverarbeitung",
          "Speech recognition",
          "Spracherkennung",
          "Computational linguistics",
          "Computerlinguistik",
          "Audio AI",
        ],
        ["Sprachverarbeitung", "Spracherkennung"],
      ),
    ],
  },
  {
    id: "robotics-and-automation",
    label: "Robotics and automation",
    hint: "Robot software, autonomous systems, motion planning, controls and industrial automation.",
    options: [
      defineField(
        "robotics",
        "Robotics",
        "Robot software, perception, navigation and robotic systems.",
        [
          "Robotics",
          "Robotik",
          "Robotics Engineer",
          "Robotikingenieur",
          "Robotics software",
          "Roboterprogrammierung",
          "ROS",
          "Sensor fusion",
        ],
        [
          "Robotikingenieur",
          "Robotik-Softwareentwickler",
          "Sensorfusion",
          "Lokalisierung und Kartierung",
          "Bewegungsplanung",
        ],
      ),
      defineField(
        "autonomous-systems",
        "Autonomous systems",
        "Autonomous vehicles, drones and intelligent mobility.",
        [
          "Autonomous systems",
          "Autonome Systeme",
          "Autonomous driving",
          "Autonomes Fahren",
          "ADAS",
          "Drohnen",
          "Autonomous Systems Engineer",
        ],
        ["Autonome Systeme"],
      ),
      defineField(
        "automation-and-control",
        "Automation and control",
        "Industrial automation, process control and production systems.",
        [
          "Industrial automation",
          "Automatisierungstechnik",
          "Control systems",
          "Regelungstechnik",
          "Automation Engineer",
          "SPS-Programmierung",
          "Process automation",
        ],
        ["Regelungstechnik", "Automatisierungstechnik"],
      ),
      defineField(
        "mechatronics",
        "Mechatronics",
        "Electromechanical systems, actuators and machine integration.",
        [
          "Mechatronics",
          "Mechatronik",
          "Mechatronics Engineer",
          "Electromechanical systems",
          "Elektromechanik",
        ],
        ["Mechatronik"],
      ),
      defineField(
        "simulation",
        "Simulation and digital twins",
        "Simulation, digital twins and virtual testing.",
        [
          "Simulation engineering",
          "Simulationstechnik",
          "Digital twin",
          "Digitaler Zwilling",
          "Modelling and simulation",
          "Virtuelle Inbetriebnahme",
          "Simulation Engineer",
        ],
        ["Simulationstechnik"],
      ),
    ],
  },
  {
    id: "infrastructure-and-security",
    label: "Infrastructure and security",
    aliases: [
      "Cloud, infrastructure and security",
      "cloud-infrastructure-and-security",
    ],
    hint: "Cloud platforms, DevOps, reliability, networking, cybersecurity and IT operations.",
    options: [
      defineField(
        "cloud-and-platform",
        "Cloud and platform engineering",
        "Cloud architecture, developer platforms and container infrastructure.",
        [
          "Cloud engineering",
          "Cloud-Entwicklung",
          "Platform engineering",
          "Plattformentwicklung",
          "Cloud Engineer",
          "Cloud infrastructure",
          "Kubernetes",
        ],
        ["Cloud-Entwickler", "Plattform-Entwickler"],
      ),
      defineField(
        "devops-and-reliability",
        "DevOps and reliability",
        "Delivery automation, service reliability and observability.",
        [
          "DevOps",
          "Build- und Release-Management",
          "Site reliability engineering",
          "Betriebsautomatisierung",
          "SRE",
          "CI/CD",
          "Observability",
        ],
        [
          "DevOps Engineer",
          "Site Reliability Engineer",
          "Build- und Release-Management",
        ],
      ),
      defineField(
        "it-infrastructure",
        "IT infrastructure and networking",
        "Systems administration, networking and telecommunications infrastructure.",
        [
          "IT infrastructure",
          "IT-Infrastruktur",
          "Network engineering",
          "Netzwerktechnik",
          "System administration",
          "Systemadministration",
          "Telekommunikation",
        ],
        ["Systemadministrator", "Netzwerktechniker"],
      ),
      defineField(
        "cybersecurity",
        "Cybersecurity",
        "Information security, application security and cloud security.",
        [
          "Cybersecurity",
          "IT-Sicherheit",
          "Information security",
          "Informationssicherheit",
          "Application security",
          "Cloud-Sicherheit",
          "Security Engineer",
        ],
        ["IT-Sicherheit", "Anwendungssicherheit", "Cloud-Sicherheit"],
      ),
      defineField(
        "it-operations",
        "IT support and operations",
        "Technical support, IT service management and operational systems.",
        [
          "IT support",
          "IT-Support",
          "IT operations",
          "IT-Betrieb",
          "Technical support",
          "Technischer Support",
          "Service desk",
        ],
        ["IT-Support"],
      ),
    ],
  },
  {
    id: "hardware-and-electronics",
    label: "Hardware and electronics",
    hint: "Digital hardware, electronics, semiconductors and hardware verification.",
    options: [
      defineField(
        "electronics",
        "Electronics engineering",
        "Electronic systems, circuit design and board development.",
        [
          "Electronics engineering",
          "Elektrotechnik",
          "Electronic design",
          "Elektronikentwicklung",
          "Circuit design",
          "Schaltungsentwicklung",
          "PCB design",
        ],
      ),
      defineField(
        "hardware-and-semiconductors",
        "Computer hardware and semiconductors",
        "Digital hardware, chips, FPGA and hardware verification.",
        [
          "Hardware engineering",
          "Hardwareentwicklung",
          "Semiconductor engineering",
          "Halbleitertechnik",
          "FPGA",
          "ASIC design",
          "Digital design",
          "Hardware verification",
          "Hardwareverifikation",
        ],
      ),
    ],
  },
];

const splitSpecialties: Record<string, ReturnType<typeof defineField>[]> = {
  "software-engineering": [
    defineField(
      "software-development",
      "General software engineering",
      "Hands-on software development and design.",
      ["Software Engineer", "Softwareentwickler", "Software Developer"],
    ),
    defineField(
      "backend-development",
      "Backend development",
      "Server applications, services and APIs.",
      ["Backend Engineer", "Backend-Entwickler", "Backend Developer"],
    ),
    defineField(
      "frontend-development",
      "Frontend development",
      "Web interfaces and frontend applications.",
      ["Frontend Developer", "Frontend-Entwickler", "Frontend Engineer"],
    ),
    defineField(
      "full-stack-development",
      "Full-stack development",
      "Roles spanning frontend and backend development.",
      ["Full Stack Developer", "Fullstack-Entwickler", "Full Stack Engineer"],
    ),
  ],
  "web-engineering": [],
  "ai-and-ml": [
    defineField(
      "machine-learning",
      "Machine learning",
      "Applied modelling, training and model evaluation.",
      ["Machine Learning Engineer", "ML Engineer", "KI-Entwickler"],
    ),
    defineField(
      "generative-ai",
      "Generative AI and LLMs",
      "Language model applications, retrieval and generative AI.",
      ["LLM Engineer", "Generative AI Engineer", "KI-Entwickler Generative KI"],
    ),
    defineField(
      "mlops",
      "MLOps",
      "Model deployment, monitoring and ML infrastructure.",
      ["MLOps Engineer", "ML Platform Engineer", "Machine Learning Operations"],
    ),
  ],
  "cloud-and-platform": [
    defineField(
      "cloud-engineering",
      "Cloud engineering",
      "Cloud architecture, infrastructure and deployment.",
      ["Cloud Engineer", "Cloud-Ingenieur", "Cloud Infrastructure Engineer"],
    ),
    defineField(
      "platform-engineering",
      "Platform engineering",
      "Internal developer platforms and deployment tooling.",
      [
        "Platform Engineer",
        "Plattform-Entwickler",
        "Developer Platform Engineer",
      ],
    ),
  ],
  "devops-and-reliability": [
    defineField(
      "devops",
      "DevOps",
      "Build, release and infrastructure automation.",
      ["DevOps Engineer", "DevOps-Entwickler", "Build and Release Engineer"],
    ),
    defineField(
      "site-reliability",
      "Site reliability engineering",
      "Production availability and operational reliability.",
      ["Site Reliability Engineer", "SRE Engineer", "Production Engineer SRE"],
    ),
  ],
  "application-development": [
    defineField(
      "mobile-development",
      "Mobile development",
      "Android, iOS and cross-platform apps.",
      [
        "Mobile Developer",
        "Mobile-App-Entwickler",
        "Android Developer",
        "iOS Developer",
      ],
    ),
    defineField(
      "desktop-development",
      "Desktop development",
      "Native and cross-platform desktop applications.",
      ["Desktop Developer", "Desktop-Entwickler", "Desktop Software Engineer"],
    ),
  ],
};

const extraFields = [
  defineField(
    "it-consulting",
    "IT consulting",
    "Technology advisory, implementation consulting and customer delivery.",
    ["IT Consultant", "IT-Berater", "Technical Consultant"],
  ),
  defineField(
    "technical-sales",
    "Technical sales",
    "Presales, demonstrations and customer solution design.",
    ["Sales Engineer", "Presales Consultant", "Technischer Vertrieb"],
  ),
  defineField(
    "business-analysis",
    "Business analysis",
    "Business requirements and process analysis.",
    ["Business Analyst", "Business-Analyst", "Requirements Engineer"],
  ),
  defineField(
    "project-management",
    "IT project management",
    "Technology project delivery and coordination.",
    ["IT Project Manager", "IT-Projektleiter", "IT Projektmanager"],
  ),
];

const focusedQueries: Record<string, string[]> = {
  "data-engineering": [
    "Data Engineer",
    "Dateningenieur",
    "Data Platform Engineer",
  ],
  "data-analytics": ["Data Analyst", "Datenanalyst", "Analytics Analyst"],
  "data-science": ["Data Scientist", "Datenwissenschaftler", "Data Science"],
  "enterprise-software": ["SAP Developer", "SAP-Entwickler", "ERP Developer"],
};

function searchableField(option: ReturnType<typeof defineField>) {
  return {
    ...option,
    terms:
      focusedQueries[option.id] ??
      [...new Set(option.legacy.length ? option.legacy : option.terms)].slice(
        0,
        4,
      ),
  };
}

const extraSoftware = [
  defineField(
    "general-web",
    "Web development",
    "Web roles spanning application development and APIs.",
    ["Web Developer", "Webentwickler", "Web Engineer"],
  ),
];
const businessIntelligence = defineField(
  "business-intelligence",
  "Business intelligence",
  "BI development, dashboards and reporting.",
  ["BI Developer", "BI-Entwickler", "Business Intelligence Analyst"],
);

export const fieldGroups = [
  ...specialtiesByField.map(({ id, label, options }) => ({
    id,
    label,
    fields: [
      ...options.flatMap((option) => splitSpecialties[option.id] ?? [option]),
      ...(id === "software-engineering" ? extraSoftware : []),
      ...(id === "data-and-analytics" ? [businessIntelligence] : []),
    ].map(searchableField),
  })),
  {
    id: "consulting-and-business",
    label: "Consulting and business",
    fields: extraFields.map(searchableField),
  },
];

export const fields = fieldGroups.flatMap((group) => group.fields);
const fieldByName = new Map(
  fields.flatMap((field) =>
    [field.id, field.label, ...field.terms, ...field.legacy].map(
      (name) => [foldOccupation(name), field] as const,
    ),
  ),
);
for (const field of fields) fieldByName.set(foldOccupation(field.id), field);

const legacyGroups = new Map(
  specialtiesByField.flatMap(({ id, label, aliases }) => {
    const members = fieldGroups
      .find((group) => group.id === id)!
      .fields.map((field) => field.id);
    return [id, label, ...(aliases ?? [])].map(
      (name) => [foldOccupation(name), members] as const,
    );
  }),
);
const legacySpecialties = new Map<string, readonly string[]>([
  ...Object.entries(splitSpecialties)
    .filter(([, values]) => values.length)
    .map(
      ([id, values]) =>
        [foldOccupation(id), values.map((value) => value.id)] as const,
    ),

  [
    "web engineering",
    [
      "backend-development",
      "frontend-development",
      "full-stack-development",
      "general-web",
    ],
  ],
  ["application development", ["mobile-development", "desktop-development"]],
]);

const formerCombinedFields = new Map<string, string[]>([
  ["data and ai", ["data-and-analytics", "ai-and-perception"]],
  [
    "robotics and hardware",
    ["robotics-and-automation", "hardware-and-electronics"],
  ],
  [
    "mechatronics and electronics",
    ["robotics-and-automation", "hardware-and-electronics"],
  ],
]);

export function fieldFor(value: string) {
  const key = foldOccupation(value);
  const legacy = byTerm.get(key);
  return (
    fieldByName.get(key) ??
    (legacy ? fieldByName.get(foldOccupation(legacy[1])) : undefined)
  );
}

export function normalizeFields(values: readonly string[]): string[] {
  return [
    ...new Set(
      values
        .filter((value) => value.trim())
        .flatMap((value) => {
          const key = foldOccupation(value);
          const combined = formerCombinedFields.get(key);
          if (combined) return normalizeFields(combined);
          const exact = fields.find((field) => field.id === value);
          return exact
            ? [exact.id]
            : (legacyGroups.get(key) ??
                legacySpecialties.get(key) ?? [
                  fieldFor(value)?.id ?? value.trim(),
                ]);
        }),
    ),
  ];
}

export function primaryFieldSearchTerms(selected: readonly string[]) {
  return normalizeFields(selected).map(
    (value) => fieldFor(value)?.terms[0] ?? value,
  );
}

export function occupationSearchTerms(selected: readonly string[]) {
  return interleaveTerms(
    normalizeFields(selected).map((value) => fieldFor(value)?.terms ?? [value]),
  );
}

function interleaveTerms(
  groups: readonly (readonly string[])[],
  first: string[] = [],
) {
  const terms = new Map(first.map((term) => [foldOccupation(term), term]));
  const longest = Math.max(0, ...groups.map((group) => group.length));
  for (let index = 0; index < longest; index++) {
    for (const group of groups) {
      const term = group[index];
      if (!term) continue;
      const key = foldOccupation(term);
      if (key && !terms.has(key)) terms.set(key, term.trim());
    }
  }
  return [...terms.values()];
}
