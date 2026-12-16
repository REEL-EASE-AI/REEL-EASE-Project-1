/** A paragraph, a bulleted list, or a table. */
export type Block = string | { list: string[] } | { table: { head: [string, string]; rows: Array<[string, string]> } }
export interface Section { title: string; blocks: Block[] }

/** The text of "TaskFlow AI - Terms of Service.pdf" (ReelEase, last updated 16 December 2026). */
export const TERMS_EYEBROW = 'TaskFlow AI — Prototype legal documentation'

export const TERMS_DETAILS: Array<[string, string]> = [
  ['Product', 'TaskFlow AI'],
  ['Project', 'African Technology Forum (ATF) AI Challenge'],
  ['Development Team', 'ReelEase'],
]

export const TERMS_INTRO =
  'Please read these Terms of Service carefully before creating an account or using TaskFlow AI. This document governs the prototype and challenge-evaluation version of the application and does not represent an established commercial service or a registered corporate entity.'

export const TERMS_END = {
  title: 'END OF TERMS OF SERVICE',
  note: 'Issued for prototype testing and ATF AI Challenge evaluation only. Does not constitute an offer of commercial service or representation of an incorporated legal entity.',
}

export const TERMS_SECTIONS: Section[] = [
  {
    title: '1. Acceptance of These Terms',
    blocks: [
      'These Terms of Service (the "Terms") govern your access to and use of TaskFlow AI, including its task-management tools, scheduling features, reminders, integrations, and AI-powered assistant (collectively, the "Service"). TaskFlow AI is an AI-powered task-management prototype developed by the ReelEase team ("ReelEase", "we", "us", or "our") as part of the African Technology Forum (ATF) AI Challenge.',
      'By creating an account, accessing, or using the Service, you agree to be bound by these Terms and to use the application responsibly. If you do not agree to these Terms, you must discontinue use of the Service immediately. If you access the Service on behalf of a team or organisation, you confirm that you have authority to accept these Terms on its behalf.',
    ],
  },
  {
    title: '2. Eligibility and User Accounts',
    blocks: [
      'TaskFlow AI is not restricted exclusively to individuals aged 18 and above; however, you must use the Service in compliance with all applicable laws and any minimum age or legal capacity requirements in your jurisdiction.',
      'Certain features require creating an account using the authentication methods provided by the application (currently Supabase authentication with email and password sign-in). When using an account, you agree to:',
      {
        list: [
          'Provide accurate and current registration information and keep your account details up to date.',
          'Maintain the confidentiality and security of your login credentials and accept responsibility for activity carried out through your account.',
          "Refrain from creating an account using false details, impersonating another person, or accessing another user's account without authorisation.",
          'Notify the ReelEase development team promptly through the available project or testing communication channels if you suspect unauthorised access to your account.',
        ],
      },
    ],
  },
  {
    title: '3. Description of the Service',
    blocks: [
      'TaskFlow AI provides tools to organise, manage, and execute personal tasks and schedules through standard controls and natural-language instructions. Depending on availability in the current prototype build, features may include creating and organising tasks, editing task details, marking tasks as completed or reopening them, rescheduling or deleting tasks, receiving reminders, connecting supported calendars, and interacting with an AI assistant to summarise priorities or suggest daily and weekly plans.',
      'Because TaskFlow AI is an active challenge prototype, features may be experimental, incomplete, modified, or temporarily unavailable. AI-generated plans and suggestions are provided for productivity assistance only and are not a substitute for your own judgement, professional advice, or emergency services.',
    ],
  },
  {
    title: '4. User Content and Data Rights',
    blocks: [
      'You retain ownership of the task titles, list names, descriptions, deadlines, notes, instructions, and scheduling information you submit to the Service ("User Content"). You grant ReelEase a limited, non-exclusive licence to host, store, process, reproduce, and display your User Content solely as reasonably necessary to operate, maintain, secure, and evaluate the Service.',
      'You are responsible for ensuring that you have all rights and permissions needed to submit your User Content and that your submissions do not infringe third-party rights. Do not submit passwords, financial credentials, regulated personal data, or confidential business information into task fields or AI prompts.',
    ],
  },
  {
    title: '5. AI Assistant and Third-Party AI Providers',
    blocks: [
      'TaskFlow AI uses third-party artificial intelligence services—specifically OpenAI and Google Gemini—to interpret natural-language instructions, generate responses, and support task-management workflows. When you submit a prompt or request AI assistance, relevant prompt text, task descriptions, and task context may be transmitted to the applicable AI provider for processing.',
      'AI-generated outputs may be inaccurate, incomplete, outdated, or unsuitable for your specific circumstances. You must review all AI-generated tasks, dates, times, priorities, and summaries before relying on them. The AI assistant must not be relied upon as an authoritative source for medical, legal, financial, safety-critical, or other professional decisions.',
      'Data transmitted to OpenAI and Google Gemini is also subject to their respective terms, privacy policies, and service configurations. You should therefore avoid submitting sensitive or confidential information through AI-powered features.',
    ],
  },
  {
    title: '6. Task Changes, Execution, and User Confirmation',
    blocks: [
      'Where enabled, the AI assistant may create, edit, complete, reopen, reschedule, or delete tasks based on your instructions. By submitting an instruction, you authorise the requested task operation within the permissions available to your account. Where the Service prompts you for explicit confirmation—such as before deleting records or making significant changes—you must review the proposed details carefully before confirming.',
      'A task operation is not complete until the Service confirms that the change has been saved. Ambiguous instructions, connectivity issues, technical faults, or AI misunderstandings may result in delayed, incomplete, or unintended actions. You remain responsible for verifying your task records after any operation.',
    ],
  },
  {
    title: '7. Reminders, Notifications, and Scheduling',
    blocks: [
      'Where supported, TaskFlow AI may deliver task reminders, scheduling updates, or notifications. Delivery depends on application configuration, device settings, operating system permissions, internet connectivity, and third-party services, and may be delayed, filtered, interrupted, or fail to arrive.',
      'You remain solely responsible for monitoring critical deadlines, appointments, and commitments independently. Do not rely on TaskFlow AI notifications as your sole reminder mechanism for time-sensitive obligations.',
    ],
  },
  {
    title: '8. External Services and Integrations',
    blocks: [
      "TaskFlow AI may support optional integrations with external services, including Google Calendar. Connecting an external account requires you to authorise specific permissions, which you should review carefully before proceeding. Information accessed through an integration is used solely to deliver the authorised functionality and remains subject to the third-party provider's own terms and privacy policies.",
      'If the Service assists in preparing or initiating actions involving an external provider, such actions are not final until confirmed by the relevant external service. You may disconnect an integration or revoke access permissions where supported; doing so may disable dependent features and does not automatically erase data previously stored within TaskFlow AI or by the external provider.',
    ],
  },
  {
    title: '9. Acceptable Use',
    blocks: [
      'You agree to use TaskFlow AI lawfully and responsibly. You must not:',
      {
        list: [
          'Use the Service for any unlawful, fraudulent, abusive, deceptive, or harmful purpose.',
          "Access, alter, scrape, or disclose another user's account or records without authorisation.",
          "Upload malicious code, interfere with the Service's operation, or attempt to bypass authentication or security controls.",
          'Probe, scan, or test the vulnerability of the Service or its underlying infrastructure without prior written authorisation from the ReelEase team.',
          'Overload, disrupt, or degrade the infrastructure supporting the Service, or submit content you are not authorised to disclose.',
          'Reverse engineer, decompile, or attempt to extract source code, underlying models, or non-public system components, except to the extent permitted by applicable law.',
        ],
      },
      'We may suspend or restrict access immediately where we reasonably suspect a breach of these rules or a security risk to the prototype.',
    ],
  },
  {
    title: '10. Third-Party Infrastructure and Dependencies',
    blocks: [
      'TaskFlow AI relies on independent third-party technology providers to operate its prototype infrastructure:',
      {
        table: {
          head: ['Provider', 'Role in Current Prototype Architecture'],
          rows: [
            ['OpenAI', 'Natural-language processing, instruction interpretation, and AI response generation.'],
            ['Google Gemini', 'Natural-language processing, instruction interpretation, and AI response generation.'],
            ['Supabase', 'User authentication (email and password sign-in) and database storage infrastructure.'],
            ['Render & Vercel', 'Application hosting, backend services, and frontend deployment infrastructure.'],
            ['Google Calendar', 'Optional external calendar synchronisation and scheduling integration (where enabled).'],
          ],
        },
      },
      'These providers operate independently under their own terms and privacy policies. Outages, API changes, rate limits, or restrictions affecting any third-party provider may impact the availability or performance of TaskFlow AI. ReelEase may modify, replace, or discontinue technical providers as development progresses.',
    ],
  },
  {
    title: '11. Service Availability, Maintenance, and Support',
    blocks: [
      'Because TaskFlow AI is an active development and evaluation prototype, we do not guarantee continuous, uninterrupted, or error-free operation. We may update, modify, suspend, or discontinue features at any time for maintenance, testing, security, or challenge evaluation.',
      'Formal commercial support agreements and dedicated support desks have not yet been established. Where significant technical issues or updates affect active testers, the ReelEase team may share notices through existing project or challenge communication channels. Any stated resolution timelines are estimates only.',
    ],
  },
  {
    title: '12. Fees and Paid Features',
    blocks: [
      'TaskFlow AI is currently provided free of charge for demonstration, testing, and evaluation within the African Technology Forum (ATF) AI Challenge. No subscription obligation, usage fee, or payment arrangement is created by these Terms. If commercial pricing or paid features are introduced in a future release, applicable fees, billing cycles, renewal terms, and refund policies will be communicated clearly before any charge is incurred.',
    ],
  },
  {
    title: '13. Intellectual Property',
    blocks: [
      'TaskFlow AI—including its software, architecture, user interface designs, documentation, branding, and original development materials created by the ReelEase team—is protected by applicable intellectual property laws, challenge rules, and contributor agreements. These Terms do not establish ownership allocations among individual ReelEase team members.',
      'Subject to your compliance with these Terms, we grant you a limited, personal, non-exclusive, non-transferable, and revocable right to access and use the Service for evaluation and personal productivity. You may not copy, modify, distribute, sell, lease, or create derivative works from the Service except as expressly permitted by us or under an applicable open-source licence.',
    ],
  },
  {
    title: '14. Suspension, Termination, and Account Deletion',
    blocks: [
      'You may stop using TaskFlow AI at any time. Where account deletion functionality is available in the prototype, you may permanently delete your account through the application settings, which will remove access to your account and associated task records.',
      'We may suspend or terminate your access at any time if we reasonably believe you have breached these Terms, compromised security, or misused the prototype. Upon termination, your right to use the Service ends immediately. Account deletion does not guarantee instantaneous erasure from encrypted backups, system logs, or third-party provider caches, which are cleared according to underlying infrastructure retention schedules.',
    ],
  },
  {
    title: '15. Privacy, Data Handling, and Security',
    blocks: [
      'In operating the prototype, TaskFlow AI processes account credentials, task records, natural-language prompts, AI-generated outputs, technical diagnostics, and authorised integration data across our infrastructure providers (Supabase, Render, Vercel, OpenAI, and Google Gemini).',
      'We apply reasonable technical and access-control measures intended to keep user task records private to each authenticated account; however, no online service or prototype environment can guarantee absolute security. These Terms do not replace a standalone Privacy Policy, which will be published prior to any broader public or commercial launch to detail data collection, retention, and user privacy rights.',
    ],
  },
  {
    title: '16. Disclaimers of Warranties',
    blocks: [
      'To the maximum extent permitted by applicable law, TaskFlow AI is provided on an "as is" and "as available" basis for prototype testing and evaluation. ReelEase makes no warranties, express or implied, regarding reliability, accuracy, completeness, uninterrupted availability, fitness for a particular purpose, or compatibility across devices. You remain responsible for maintaining independent records of important tasks and commitments.',
    ],
  },
  {
    title: '17. Limitation of Liability',
    blocks: [
      'To the maximum extent permitted by applicable law, the ReelEase development team shall not be liable for any indirect, incidental, special, consequential, or punitive damages, or for any loss of data, profits, revenue, productivity, or goodwill arising out of or related to your use of—or inability to use—TaskFlow AI, including losses resulting from inaccurate AI outputs, ambiguous instructions, missed reminders, failed task operations, or third-party service interruptions.',
      'Because the prototype is provided free of charge, our aggregate liability for any claim arising out of these Terms is limited to the minimum amount permitted by applicable law. Nothing in these Terms excludes or limits liability that cannot lawfully be excluded under applicable law.',
    ],
  },
  {
    title: '18. Changes to These Terms',
    blocks: [
      'We may revise these Terms from time to time as TaskFlow AI evolves during and after the ATF AI Challenge. When updates are made, we will update the "Last Updated" date at the top of this document and, where practical, notify active testers through project communication channels. Your continued use of the Service after updated Terms are made available constitutes acceptance of the revised Terms.',
    ],
  },
  {
    title: '19. Governing Law and Dispute Resolution',
    blocks: [
      'These Terms are governed by and construed in accordance with the laws of the Federal Republic of Nigeria, without regard to conflict-of-law principles. Before initiating any formal dispute proceedings, you and the ReelEase team agree to attempt in good faith to resolve any concern informally through the project communication channels. Any future commercial release will include a formal review of applicable jurisdictional and regulatory requirements.',
    ],
  },
  {
    title: '20. Project and Contact Information',
    blocks: [
      'Product: TaskFlow AI | Development Team: ReelEase | Project: African Technology Forum (ATF) AI Challenge',
      'TaskFlow AI is currently operated as an evaluation prototype for the ATF AI Challenge. A separate registered corporate entity, dedicated support email address, website URL, and postal address have not yet been established. Testers, judges, and evaluators should direct any questions, feedback, or security reports through the official project or challenge communication channels provided by the ReelEase team.',
    ],
  },
]
