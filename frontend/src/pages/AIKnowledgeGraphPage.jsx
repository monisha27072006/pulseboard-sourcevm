import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background, Controls, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider, useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import api from '../api/client';
import { subscribeToKnowledgeGraphUpdates } from '../utils/chatObservabilityEvents';
import './AIKnowledgeGraphPage.css';

const MODELS = ['Gemini', 'Groq', 'Qwen', 'OpenRouter'];
const COLORS = { Gemini: '#4d9dff', Groq: '#22d3ee', Qwen: '#aa88ff', OpenRouter: '#55d6a0' };

function knowledgeId(entity) {
  return String(entity.normalizedName || entity.name || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
}

function providerEvidence(sources, provider, messageId) {
  return (sources || []).filter((source) => (
    source.provider === provider && (!source.messageId || String(source.messageId) === String(messageId))
  ));
}

function buildModelDiagram(snapshot, provider, showAllEntities) {
  const message = snapshot?.message;
  const messageId = String(snapshot?.messageId || message?.id || '');
  const prompt = message?.text || snapshot?.prompt || '';
  const response = message?.responses?.find((item) => item.provider === provider);
  const color = COLORS[provider];
  const nodes = [];
  const edges = [];

  if (!prompt.trim()) return { nodes, edges, provider, promptId: '' };

  const promptId = `${messageId || 'draft'}-${provider}-prompt`;
  const modelId = `${messageId || 'draft'}-${provider}-model`;
  nodes.push({
    id: promptId,
    type: 'diagram',
    position: { x: 0, y: 0 },
    data: {
      kind: 'prompt',
      title: 'USER PROMPT',
      label: prompt,
      provider,
      description: prompt,
      sources: [],
    },
  });
  nodes.push({
    id: modelId,
    type: 'diagram',
    position: { x: 170, y: 0 },
    data: {
      kind: 'model',
      title: 'AI MODEL',
      label: provider,
      provider,
      status: response?.status || (messageId ? 'pending' : 'draft'),
      sublabel: response?.model || 'Waiting for submission',
      description: `${provider}\nStatus: ${response?.status || (messageId ? 'pending' : 'draft')}\nModel: ${response?.model || 'Not recorded'}\nLatency: ${Number.isFinite(response?.latencyMs) ? `${response.latencyMs} ms` : 'Not available'}\nTokens: ${response?.inputTokens ?? '—'} input / ${response?.outputTokens ?? '—'} output`,
      sources: [],
    },
  });
  edges.push({
    id: `${provider}-prompt-model`,
    source: promptId,
    target: modelId,
    sourceHandle: 'right-source',
    targetHandle: 'left-target',
    label: 'prompt',
    animated: ['pending', 'running'].includes(response?.status),
    style: { stroke: color, strokeWidth: 2 },
    labelStyle: { fill: '#c4d2e3', fontSize: 10 },
    markerEnd: { type: MarkerType.ArrowClosed, color },
  });

  const responseIsReady = ['completed', 'failed'].includes(response?.status);
  let responseId = '';
  if (responseIsReady) {
    responseId = `${messageId}-${provider}-response`;
    const failed = response.status === 'failed' || !response.response?.trim();
    const responseText = failed
      ? response.error || 'The provider returned no response.'
      : response.response;
    nodes.push({
      id: responseId,
      type: 'diagram',
      position: { x: 340, y: 0 },
      data: {
        kind: failed ? 'failure' : 'response',
        title: failed ? 'PROVIDER ERROR' : 'ACTUAL RESPONSE',
        label: failed ? `${provider} failed` : 'Response',
        provider,
        status: response.status,
        sublabel: failed ? response.error || 'No response available' : `${response.outputTokens ?? '—'} output tokens`,
        description: responseText,
        sources: [],
      },
    });
    edges.push({
      id: `${provider}-model-response`,
      source: modelId,
      target: responseId,
      sourceHandle: 'right-source',
      targetHandle: 'left-target',
      label: failed ? 'failed' : 'generated',
      animated: !failed,
      style: { stroke: failed ? '#fa7c8b' : color, strokeWidth: 2 },
      labelStyle: { fill: '#c4d2e3', fontSize: 10 },
      markerEnd: { type: MarkerType.ArrowClosed, color: failed ? '#fa7c8b' : color },
    });
  }

  const failed = response?.status === 'failed' || (response?.status === 'completed' && !response.response?.trim());
  const entities = (snapshot?.entities || [])
    .map((entity) => ({ entity, sources: providerEvidence(entity.sources, provider, messageId) }))
    .filter(({ entity, sources }) => knowledgeId(entity) && sources.length);
  const entityIds = new Set(entities.map(({ entity }) => knowledgeId(entity)));
  const relationRows = (snapshot?.relationships || []).filter((relation) => (
    providerEvidence(relation.evidence, provider, messageId).length > 0
  ));
  const relationDegree = new Map();
  relationRows.forEach((relation) => {
    relationDegree.set(relation.sourceId, (relationDegree.get(relation.sourceId) || 0) + 1);
    relationDegree.set(relation.targetId, (relationDegree.get(relation.targetId) || 0) + 1);
  });
  const mainTopic = [...entities].sort((a, b) => (
    (relationDegree.get(knowledgeId(b.entity)) || 0) - (relationDegree.get(knowledgeId(a.entity)) || 0)
    || Number(b.entity.category === 'concept') - Number(a.entity.category === 'concept')
  ))[0];
  const topicId = mainTopic ? `${messageId}-${provider}-topic` : '';
  const topicKey = mainTopic ? knowledgeId(mainTopic.entity) : '';
  if (topicId && !failed) {
    nodes.push({
      id: topicId,
      type: 'diagram',
      position: { x: responseIsReady ? 340 : 170, y: responseIsReady ? 125 : 105 },
      data: {
        kind: 'topic',
        title: 'EXTRACTED TOPIC',
        label: mainTopic.entity.name,
        provider,
        description: mainTopic.entity.description || mainTopic.sources[0]?.excerpt || mainTopic.entity.name,
        sources: mainTopic.sources,
      },
    });
    if (responseId) {
      edges.push({
        id: `${provider}-response-topic`,
        source: responseId,
        target: topicId,
        sourceHandle: 'bottom-source',
        targetHandle: 'top-target',
        label: 'focuses on',
        animated: true,
        style: { stroke: color, strokeWidth: 1.8 },
        labelStyle: { fill: '#c4d2e3', fontSize: 10 },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      });
    } else {
      edges.push({
        id: `${provider}-model-topic`,
        source: modelId,
        target: topicId,
        sourceHandle: 'bottom-source',
        targetHandle: 'top-target',
        label: 'extracting',
        animated: true,
        style: { stroke: color, strokeWidth: 1.8 },
        labelStyle: { fill: '#c4d2e3', fontSize: 10 },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      });
    }
  }

  const detailEntities = entities
    .filter(({ entity }) => knowledgeId(entity) !== topicKey)
    .sort((a, b) => (
      (relationDegree.get(knowledgeId(b.entity)) || 0) - (relationDegree.get(knowledgeId(a.entity)) || 0)
      || Number(b.entity.category === 'concept') - Number(a.entity.category === 'concept')
      || a.entity.name.localeCompare(b.entity.name)
    ));
  const overviewLimit = 8;
  const shownEntities = showAllEntities ? detailEntities : detailEntities.slice(0, overviewLimit);
  const hiddenEntities = showAllEntities ? [] : detailEntities.slice(overviewLimit);
  const detailStartY = 220;
  const columns = 4;
  const relationEntityKeys = new Set(relationRows.flatMap((relation) => [relation.sourceId, relation.targetId]));
  shownEntities.forEach(({ entity, sources }, index) => {
    const id = knowledgeId(entity);
    const row = Math.floor(index / columns);
    const column = index % columns;
    const detailId = `${messageId}-${provider}-entity-${id}`;
    nodes.push({
      id: detailId,
      type: 'diagram',
      position: {
        x: column * 165,
        y: detailStartY + row * 105,
      },
      data: {
        kind: 'entity',
        title: entity.category || 'CONCEPT',
        label: entity.name,
        provider,
        description: entity.description || sources[0]?.excerpt || entity.name,
        sources,
      },
    });
    const parentId = topicId || responseId || modelId;
    if (!failed && !relationEntityKeys.has(id)) {
      edges.push({
        id: `${provider}-topic-${id}`,
        source: parentId,
        target: detailId,
        sourceHandle: 'bottom-source',
        targetHandle: 'top-target',
        label: topicId ? 'explores' : 'mentions',
        animated: true,
        style: { stroke: color, strokeWidth: 1.5 },
        labelStyle: { fill: '#bccbde', fontSize: 9 },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      });
    }
  });

  if (hiddenEntities.length) {
    const moreId = `${messageId}-${provider}-more`;
    const row = Math.ceil(shownEntities.length / columns);
    nodes.push({
      id: moreId,
      type: 'diagram',
      position: { x: (shownEntities.length % columns) * 165, y: detailStartY + row * 105 },
      data: {
        kind: 'more',
        title: 'ADDITIONAL CONCEPTS',
        label: `${hiddenEntities.length} more concepts`,
        provider,
        description: 'Double-click to expand all extracted concepts. Each item retains its provider-specific response evidence.',
        sources: hiddenEntities.flatMap(({ sources }) => sources),
        additionalEntities: hiddenEntities.map(({ entity, sources }) => ({
          name: entity.name,
          category: entity.category,
          description: entity.description || sources[0]?.excerpt || entity.name,
          sources,
        })),
      },
    });
    if (!failed) {
      edges.push({
        id: `${provider}-topic-more`,
        source: topicId || responseId || modelId,
        target: moreId,
        sourceHandle: 'bottom-source',
        targetHandle: 'top-target',
        label: 'expand',
        style: { stroke: color, strokeWidth: 1.5 },
        labelStyle: { fill: '#bccbde', fontSize: 9 },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      });
    }
  }

  relationRows.forEach((relation, index) => {
    const sourceKey = relation.sourceId;
    const targetKey = relation.targetId;
    if (!entityIds.has(sourceKey) || !entityIds.has(targetKey)) return;
    const source = sourceKey === topicKey ? topicId : `${messageId}-${provider}-entity-${sourceKey}`;
    const target = targetKey === topicKey ? topicId : `${messageId}-${provider}-entity-${targetKey}`;
    if (source === target) return;
    if (!nodes.some((node) => node.id === source) || !nodes.some((node) => node.id === target)) return;
    edges.push({
      id: `${provider}-relation-${index}-${sourceKey}-${targetKey}`,
      source,
      target,
      label: relation.type,
      animated: true,
      style: { stroke: `${color}cc`, strokeWidth: 1.7 },
      labelStyle: { fill: '#e0e9f4', fontSize: 9 },
      markerEnd: { type: MarkerType.ArrowClosed, color },
      data: { sources: providerEvidence(relation.evidence, provider, messageId) },
    });
  });

  return { nodes, edges, provider, promptId };
}

function DiagramNode({ data, selected }) {
  return (
    <div className={`kg-diagram-node is-${data.kind} ${data.status === 'running' ? 'is-processing' : ''} ${selected ? 'is-selected' : ''}`} style={{ '--model-color': COLORS[data.provider] }}>
      <Handle id="left-target" type="target" position={Position.Left} />
      <Handle id="top-target" type="target" position={Position.Top} />
      <span className="kg-diagram-kicker">{data.title}</span>
      <strong>{data.label}</strong>
      {data.sublabel && <small>{data.sublabel}</small>}
      {data.kind === 'model' && data.status && (
        <small className={`kg-diagram-status is-${data.status}`}>
          {data.status === 'pending' ? 'Waiting' : data.status === 'running' ? 'Processing' : data.status}
        </small>
      )}
      <Handle id="right-source" type="source" position={Position.Right} />
      <Handle id="bottom-source" type="source" position={Position.Bottom} />
    </div>
  );
}

const nodeTypes = { diagram: DiagramNode };

function ModelFlow({ graph, provider, onSelect, showAllEntities, setShowAllEntities }) {
  const { fitView } = useReactFlow();
  const [resetToken, setResetToken] = useState(0);
  const [hoveredId, setHoveredId] = useState('');
  const [expandedId, setExpandedId] = useState('');
  const nodeClickTimer = useRef(null);
  const graphKey = useMemo(() => [
    graph.nodes.map((node) => `${node.id}:${node.data.label}`).join('|'),
    graph.edges.map((edge) => edge.id).join('|'),
  ].join('::'), [graph]);
  const fitMinZoom = graph.nodes.length <= 16 ? 0.3 : 0.12;

  useEffect(() => {
    if (!graph.nodes.length) return undefined;
    const timer = window.setTimeout(() => fitView({ padding: 0.08, duration: 220, minZoom: fitMinZoom, maxZoom: 1.15 }), 75);
    return () => window.clearTimeout(timer);
  }, [fitView, fitMinZoom, graphKey, resetToken, graph.nodes.length]);

  useEffect(() => () => window.clearTimeout(nodeClickTimer.current), []);

  useEffect(() => {
    const canvas = document.querySelector(`[data-model-flow="${provider}"]`);
    if (!canvas) return undefined;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fitView({ padding: 0.08, duration: 160, minZoom: fitMinZoom, maxZoom: 1.15 }));
    });
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [fitView, fitMinZoom, provider]);

  const expandedConnections = expandedId
    ? new Set([
      expandedId,
      ...graph.edges.filter((edge) => edge.source === expandedId || edge.target === expandedId)
        .flatMap((edge) => [edge.source, edge.target]),
    ])
    : null;
  const visibleNodes = graph.nodes.filter((node) => !expandedConnections || expandedConnections.has(node.id)).map((node) => {
    const connected = graph.edges
      .filter((edge) => edge.source === hoveredId || edge.target === hoveredId)
      .flatMap((edge) => [edge.source, edge.target]);
    return {
      ...node,
      className: hoveredId && node.id !== hoveredId && !connected.includes(node.id) ? 'is-dimmed' : '',
    };
  });
  const visibleEdges = graph.edges.filter((edge) => !expandedConnections || (
    expandedConnections.has(edge.source) && expandedConnections.has(edge.target)
  )).map((edge) => ({
    ...edge,
    className: hoveredId && edge.source !== hoveredId && edge.target !== hoveredId ? 'is-edge-dimmed' : '',
  }));
  const expandedNode = graph.nodes.find((node) => node.id === expandedId);

  return (
    <div className="kg-model-canvas" data-model-flow={provider}>
      {graph.nodes.length ? (
        <>
          <ReactFlow
            nodes={visibleNodes}
            edges={visibleEdges}
            nodeTypes={nodeTypes}
            minZoom={0.1}
            maxZoom={1.8}
            onNodeClick={(_, node) => {
              window.clearTimeout(nodeClickTimer.current);
              nodeClickTimer.current = window.setTimeout(() => onSelect({ ...node.data, provider }), 230);
            }}
            onNodeDoubleClick={(_, node) => {
              window.clearTimeout(nodeClickTimer.current);
              if (node.data.kind === 'more') {
                setShowAllEntities(true);
                setExpandedId('');
              } else {
                setExpandedId((current) => current === node.id ? '' : node.id);
              }
            }}
            onNodeMouseEnter={(_, node) => setHoveredId(node.id)}
            onNodeMouseLeave={() => setHoveredId('')}
            onEdgeClick={(_, edge) => onSelect({
              title: edge.label || 'Relationship',
              label: edge.label || 'Relationship',
              description: edge.data?.sources?.map((source) => source.excerpt).join('\n\n')
                || `${graph.nodes.find((node) => node.id === edge.source)?.data.label} ${edge.label} ${graph.nodes.find((node) => node.id === edge.target)?.data.label}`,
              sources: edge.data?.sources || [],
              provider,
            })}
            onPaneClick={() => {
              window.clearTimeout(nodeClickTimer.current);
              onSelect(null);
              setExpandedId('');
            }}
          >
            <Background color="#25334b" gap={24} size={1} />
            <Controls showInteractive={false} />
          </ReactFlow>
          <button type="button" className="kg-model-reset" onClick={() => {
            setExpandedId('');
            setShowAllEntities(false);
            setResetToken((value) => value + 1);
          }}>{showAllEntities ? 'Overview' : 'Reset view'}</button>
          {expandedNode && (
            <div className="kg-expand-note">
              Showing connections for <strong>{expandedNode.data.label}</strong>
              <button type="button" onClick={() => setExpandedId('')}>Close</button>
            </div>
          )}
        </>
      ) : (
        <div className="kg-model-empty">
          <span className={`kg-empty-orb tone-${provider.toLowerCase()}`} />
          <strong>{provider === 'Gemini' ? 'Waiting for a prompt' : 'No response yet'}</strong>
          <small>Submit a prompt in Multi-AI Chat to see this model’s independent diagram.</small>
        </div>
      )}
    </div>
  );
}

function ModelDiagram({ provider, snapshot, draftPrompt, onSelect }) {
  const [showAllEntities, setShowAllEntities] = useState(false);
  const graph = useMemo(() => buildModelDiagram(snapshot || { prompt: draftPrompt }, provider, showAllEntities), [snapshot, draftPrompt, provider, showAllEntities]);
  const response = snapshot?.message?.responses?.find((item) => item.provider === provider);
  const state = response?.status || (snapshot?.messageId ? 'pending' : draftPrompt ? 'draft' : 'empty');

  return (
    <section className={`kg-model-card tone-${provider.toLowerCase()}`} aria-label={`${provider} knowledge diagram`}>
      <header className="kg-model-card-header">
        <span className="kg-provider-mark">{provider.slice(0, 1)}</span>
        <div className="kg-model-heading">
          <h2>{provider} Knowledge Diagram</h2>
          <small>{response?.model || (state === 'draft' ? 'Prompt preview' : 'Model ID unavailable')}</small>
        </div>
        <span className={`kg-model-state is-${state}`}>
          <i />
          {state === 'running' ? 'Processing' : state === 'pending' ? 'Waiting' : state === 'completed' ? 'Completed' : state === 'failed' ? 'Failed' : state === 'draft' ? 'Draft' : 'Ready'}
        </span>
      </header>
      <div className="kg-model-flow">
        <ReactFlowProvider>
          <ModelFlow
            graph={graph}
            provider={provider}
            onSelect={onSelect}
            showAllEntities={showAllEntities}
            setShowAllEntities={setShowAllEntities}
          />
        </ReactFlowProvider>
      </div>
    </section>
  );
}

export default function AIKnowledgeGraphPage() {
  const [snapshot, setSnapshot] = useState(null);
  const [draftPrompt, setDraftPrompt] = useState('');
  const [selectedDetails, setSelectedDetails] = useState(null);

  const setLiveMessage = useCallback((event) => {
    if (!event?.messageId) return;
    const message = event.message || {};
    setSnapshot((current) => ({
      ...(current || {}),
      messageId: String(event.messageId),
      conversationId: String(event.conversationId || current?.conversationId || ''),
      sessionId: message.sessionId || current?.sessionId || '',
      prompt: message.text || current?.prompt || '',
      message: { ...(current?.message || {}), ...message, id: String(event.messageId) },
      entities: current?.messageId === String(event.messageId) ? current.entities || [] : [],
      relationships: current?.messageId === String(event.messageId) ? current.relationships || [] : [],
    }));
    setSelectedDetails(null);
  }, []);

  useEffect(() => {
    let active = true;
    api.get('/knowledge-graph', { params: { limit: 1 } })
      .then(({ data }) => {
        const latest = data?.data?.[0];
        if (active && latest) setSnapshot(latest);
      })
      .catch((error) => console.error('Unable to load knowledge diagrams:', error.response?.data?.error || error.message));
    return () => { active = false; };
  }, []);

  useEffect(() => subscribeToKnowledgeGraphUpdates((event) => {
    if (event?.type === 'typing') {
      setDraftPrompt(event.prompt || '');
      setSelectedDetails(null);
      setSnapshot(null);
    } else if (event?.type === 'submitted') {
      setDraftPrompt('');
      setLiveMessage(event);
    } else if (event?.type === 'execution') {
      setLiveMessage(event);
    }
  }), [setLiveMessage]);

  const messageId = String(snapshot?.messageId || '');
  useEffect(() => {
    if (!messageId) return undefined;
    let active = true;
    let busy = false;
    let timer;
    async function refresh() {
      if (busy) return;
      busy = true;
      try {
        const { data } = await api.get('/knowledge-graph', { params: { messageId, limit: 1 } });
        const latest = data?.data?.[0];
        if (active && latest && String(latest.messageId) === messageId) {
          setSnapshot((current) => ({
            ...latest,
            message: {
              ...(current?.message || {}),
              ...(latest.message || {}),
            },
          }));
          const providersComplete = MODELS.every((provider) => {
            const modelResponse = latest.message?.responses?.find((item) => item.provider === provider);
            return ['completed', 'failed'].includes(modelResponse?.status);
          });
          if (providersComplete) window.clearInterval(timer);
        }
      } catch (error) {
        console.error('Unable to refresh model diagrams:', error.response?.data?.error || error.message);
      } finally {
        busy = false;
      }
    }
    timer = window.setInterval(refresh, 1500);
    refresh();
    return () => { active = false; window.clearInterval(timer); };
  }, [messageId]);

  return (
    <div className="kg-four-up">
      {MODELS.map((provider) => (
        <ModelDiagram
          key={provider}
          provider={provider}
          snapshot={snapshot}
          draftPrompt={draftPrompt}
          onSelect={setSelectedDetails}
        />
      ))}
      {selectedDetails && (
        <div className="kg-detail-popover" role="dialog" aria-label="Diagram node details">
          <button type="button" className="kg-detail-close" aria-label="Close details" onClick={() => setSelectedDetails(null)}>×</button>
          <span>{selectedDetails.title || selectedDetails.kind || selectedDetails.provider}</span>
          <strong>{selectedDetails.label}</strong>
          <p>{selectedDetails.description || 'No additional response evidence available.'}</p>
          {(selectedDetails.sources || []).map((source, index) => (
            <blockquote key={`${source.provider}-${index}`}>
              <i style={{ background: COLORS[source.provider] }} />
              {source.provider}: {source.excerpt}
            </blockquote>
          ))}
          {(selectedDetails.additionalEntities || []).map((entity) => (
            <blockquote key={`${selectedDetails.provider}-${entity.name}`}>
              <i style={{ background: COLORS[selectedDetails.provider] }} />
              <span><strong>{entity.name}</strong> · {entity.category}: {entity.description}</span>
            </blockquote>
          ))}
        </div>
      )}
    </div>
  );
}
