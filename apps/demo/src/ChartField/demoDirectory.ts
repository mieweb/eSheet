import {
  EntitySearchRequestError,
  type ChartDirectoryClients,
  type ChartFieldOptions,
  type EntitySearchDetail,
  type EntitySearchSession,
} from '@esheet/field-health';

const policy = {
  discoveryScope: 'myPartitions',
  mayRevealIdentity: true,
} as const;
const records = [
  { ref: 'chart-1', source: 'corporate', label: 'Jordan Ellis' },
  { ref: 'chart-2', source: 'corporate', label: 'Casey Rivera' },
  { ref: 'chart-3', source: 'protected', label: 'Avery Chen' },
] as const;

function createDemoClients(): ChartDirectoryClients {
  const grants = new Map<string, number>();
  const sessions = new Map<string, EntitySearchSession>();
  let sessionNumber = 0;

  function project(
    record: (typeof records)[number],
    selector?: string
  ): EntitySearchDetail {
    const session = selector ? sessions.get(selector) : undefined;
    if (selector && (!session || Date.parse(session.expiresAt) <= Date.now())) {
      throw new EntitySearchRequestError(403);
    }
    const expires = grants.get(record.ref) ?? 0;
    const granted = expires > Date.now();
    const visible = record.source === 'corporate' || granted || !!session;
    return {
      ...record,
      kind: 'person',
      label: visible ? record.label : 'Ave••• C.',
      state: visible ? 'visible' : 'masked',
      age: record.source === 'protected' ? 42 : undefined,
      canReveal: record.source === 'protected',
      expiresAt:
        session?.expiresAt ??
        (granted ? new Date(expires).toISOString() : undefined),
    };
  }

  function client(
    source: keyof ChartDirectoryClients
  ): ChartDirectoryClients[typeof source] {
    const scoped = records.filter((record) => record.source === source);
    function read(ref: string, selector?: string) {
      const record = scoped.find((item) => item.ref === ref);
      if (!record) throw new EntitySearchRequestError(404);
      return project(record, selector);
    }
    return {
      capabilities: async () => ({
        sessionPolicy: policy,
        supportsNormalReveal: true,
      }),
      search: async (query, selector) =>
        scoped
          .filter((record) =>
            record.label.toLowerCase().includes(query.toLowerCase())
          )
          .map((record) => {
            const projection = project(record, selector);
            return {
              ...projection,
              ordinaryAction:
                source === 'protected' && !selector
                  ? projection.state === 'masked'
                    ? 'reveal'
                    : 'remask'
                  : undefined,
            };
          }),
      read: async (ref, selector) => read(ref, selector),
      reveal: async (ref, selector) => {
        read(ref, selector);
        grants.set(ref, Date.now() + 120_000);
        return read(ref, selector);
      },
      remask: async (ref, selector) => {
        grants.delete(ref);
        return read(ref, selector);
      },
      startSession: async () => {
        const session = {
          id: `demo-session-${++sessionNumber}`,
          expiresAt: new Date(Date.now() + 120_000).toISOString(),
          sessionPolicy: policy,
        };
        sessions.set(session.id, session);
        return session;
      },
      endSession: async (id) => {
        sessions.delete(id);
        grants.clear();
      },
    };
  }
  return { corporate: client('corporate'), protected: client('protected') };
}

export const demoChartFieldOptions: ChartFieldOptions = {
  clients: createDemoClients(),
  searchGuide: 'Try Jordan, Casey, or Avery. Only fictional records are shown.',
  searchExamples: [
    {
      query: 'Jordan',
      detail: 'Find and select Jordan Ellis in the corporate directory.',
    },
    { query: 'Casey', detail: 'Find Casey Rivera in the corporate directory.' },
    {
      query: 'Avery',
      detail:
        'Find a masked chart and try Unmask for temporary access to the fictional record.',
    },
  ],
};
