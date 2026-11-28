import { Annotation, StateGraph, START, END } from '@langchain/langgraph';

const ReadingState = Annotation.Root({
  query: Annotation(),
  round: Annotation(),
  passages: Annotation(),
  evaluation: Annotation(),
  rounds: Annotation(),
  trace: Annotation(),
  result: Annotation(),
});

// Request-local state only: no checkpointer, conversation memory, or question logging.
export async function runReadingGraph(initialQuery, actions) {
  const graph = new StateGraph(ReadingState)
    .addNode('plan', () => ({
      query: initialQuery, round: 0, passages: [], rounds: [], trace: ['PLAN'],
    }))
    .addNode('retrieve', async state => {
      const found = await actions.retrieve(state.query);
      const merged = new Map(state.passages.map(passage => [passage.id, passage]));
      for (const passage of found) merged.set(passage.id, passage);
      return {
        round: state.round + 1,
        passages: [...merged.values()],
        rounds: [...state.rounds, {
          round: state.round + 1,
          retrieved: found.map(({ id, score }) => ({ id, score: Number(score.toFixed(3)) })),
        }],
        trace: [...state.trace, 'RETRIEVE'],
      };
    })
    .addNode('evaluate', async state => {
      const evaluation = await actions.evaluate(state.passages);
      const rounds = state.rounds.map(round => round.round === state.round
        ? { ...round, sufficient: evaluation.sufficient, missing: evaluation.missing }
        : round);
      return { evaluation, rounds, trace: [...state.trace, 'EVALUATE'] };
    })
    .addConditionalEdges('evaluate', state => {
      if (state.evaluation.sufficient) return 'generate';
      return state.round < 2 ? 'rewrite' : 'uncertain';
    }, ['generate', 'rewrite', 'uncertain'])
    .addNode('rewrite', async state => ({
      query: await actions.rewrite(state.query, state.evaluation.missing),
      trace: [...state.trace, 'REWRITE'],
    }))
    .addNode('generate', async state => ({
      result: await actions.generate(state.passages.filter(passage =>
        state.evaluation.relevantIds.includes(passage.id))),
      trace: [...state.trace, 'GENERATE'],
    }))
    .addNode('uncertain', state => ({
      result: actions.uncertain(state.evaluation.missing),
      trace: [...state.trace, 'UNCERTAIN'],
    }))
    .addEdge(START, 'plan')
    .addEdge('plan', 'retrieve')
    .addEdge('retrieve', 'evaluate')
    .addEdge('rewrite', 'retrieve')
    .addEdge('generate', END)
    .addEdge('uncertain', END)
    .compile();

  const state = await graph.invoke({}, { recursionLimit: 12, callbacks: [] });
  return {
    ...state.result,
    retrieval: state.passages.map(({ id, score }) => ({ id, score: Number(score.toFixed(3)) })),
    usedEvidenceIds: state.evaluation.sufficient ? state.evaluation.relevantIds : [],
    agentic: {
      engine: 'langgraph',
      maxRetrievalRounds: 2,
      retrievalRounds: state.round,
      status: state.evaluation.sufficient ? 'supported' : 'insufficient_evidence',
      trace: state.trace,
      rounds: state.rounds,
    },
  };
}
