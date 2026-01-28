'use client'

import { useState, useRef, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { callAIAgent } from '@/lib/aiAgent'
import { useRAGKnowledgeBase, uploadAndTrainDocument } from '@/lib/ragKnowledgeBase'
import { Search, Loader2, FileText, Upload, Trash2, Clock, ChevronDown, ChevronUp, Copy, CheckCircle, XCircle, BookOpen, Database, Sparkles } from 'lucide-react'

// REAL Agent Configuration from test results
const AGENT_ID = '6979feb288953e3309db3396'
const RAG_ID = '6979fea1b8b4bafdd0414473'

// TypeScript interfaces from REAL test response structure
interface SearchResult {
  answer: string
  sources: any[]
  confidence: number
  relevant_chunks_count: number
  related_topics: string[]
}

interface AgentResponse {
  status: 'success' | 'error'
  result: SearchResult
  metadata?: {
    agent_name?: string
    timestamp?: string
  }
}

interface SearchHistoryItem {
  query: string
  timestamp: string
  response: AgentResponse
}

// Citation extraction helper
function extractCitations(text: string): { text: string; citations: number[] } {
  const citations: number[] = []
  const citationRegex = /\[(\d+)\]/g
  let match
  while ((match = citationRegex.exec(text)) !== null) {
    citations.push(parseInt(match[1]))
  }
  return { text, citations }
}

// Format timestamp helper
function formatTimestamp(timestamp: string): string {
  const date = new Date(timestamp)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)

  if (diffMins < 1) return 'Just now'
  if (diffMins < 60) return `${diffMins}m ago`
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)}h ago`
  return `${Math.floor(diffMins / 1440)}d ago`
}

// Inline components (defined outside to prevent re-creation)
function SearchBar({ onSearch, loading }: { onSearch: (query: string) => void; loading: boolean }) {
  const [query, setQuery] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (query.trim()) {
      onSearch(query)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="w-full">
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
        <Input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask anything about your documents..."
          className="pl-12 pr-32 h-14 text-lg border-2 border-[#4361ee]/30 focus:border-[#4361ee] bg-white/95 backdrop-blur"
          disabled={loading}
          autoFocus
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex gap-2">
          {query && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setQuery('')}
              disabled={loading}
            >
              Clear
            </Button>
          )}
          <Button
            type="submit"
            size="sm"
            disabled={loading || !query.trim()}
            className="bg-[#4361ee] hover:bg-[#3651de] text-white px-6"
          >
            {loading ? <Loader2 className="animate-spin" size={16} /> : 'Search'}
          </Button>
        </div>
      </div>
    </form>
  )
}

function ConfidenceBadge({ confidence }: { confidence: number }) {
  const percentage = Math.round(confidence * 100)
  const color = percentage > 70 ? 'bg-green-100 text-green-800' : percentage > 40 ? 'bg-yellow-100 text-yellow-800' : 'bg-red-100 text-red-800'

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${color}`}>
      {percentage}% confidence
    </span>
  )
}

function AnswerCard({ response, onCopy }: { response: AgentResponse; onCopy: (text: string) => void }) {
  const [copied, setCopied] = useState(false)
  const [expandedSources, setExpandedSources] = useState(false)

  const handleCopy = () => {
    onCopy(response.result.answer)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const isError = response.status === 'error'
  const hasAnswer = response.result?.answer && response.result.answer.length > 0

  return (
    <Card className="bg-white border-2 border-gray-100">
      <CardHeader>
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              {isError ? (
                <XCircle className="text-red-500" size={20} />
              ) : (
                <CheckCircle className="text-green-500" size={20} />
              )}
              <CardTitle className="text-lg">
                {isError ? 'No Results Found' : 'Answer'}
              </CardTitle>
              {!isError && response.result.confidence !== undefined && (
                <ConfidenceBadge confidence={response.result.confidence} />
              )}
            </div>
            {response.result.relevant_chunks_count > 0 && (
              <CardDescription className="flex items-center gap-1.5">
                <FileText size={14} />
                Found {response.result.relevant_chunks_count} relevant {response.result.relevant_chunks_count === 1 ? 'chunk' : 'chunks'}
              </CardDescription>
            )}
          </div>
          {hasAnswer && !isError && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleCopy}
              className="text-gray-500 hover:text-gray-700"
            >
              {copied ? <CheckCircle size={16} /> : <Copy size={16} />}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div className="prose prose-sm max-w-none">
          <p className="text-gray-700 leading-relaxed whitespace-pre-wrap">
            {response.result.answer}
          </p>
        </div>

        {response.result.sources && response.result.sources.length > 0 && (
          <div className="mt-6">
            <button
              onClick={() => setExpandedSources(!expandedSources)}
              className="flex items-center gap-2 text-sm font-medium text-[#4361ee] hover:text-[#3651de]"
            >
              {expandedSources ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              View Sources ({response.result.sources.length})
            </button>
            {expandedSources && (
              <div className="mt-4 space-y-3">
                {response.result.sources.map((source: any, idx: number) => (
                  <div key={idx} className="bg-gray-50 p-4 rounded-lg border border-gray-200">
                    <div className="flex items-start gap-3">
                      <span className="flex-shrink-0 w-6 h-6 rounded-full bg-[#4361ee] text-white text-xs flex items-center justify-center font-medium">
                        {idx + 1}
                      </span>
                      <div className="flex-1">
                        <div className="text-xs text-gray-500 mb-1">
                          {source.fileName || 'Document'} {source.page && `• Page ${source.page}`}
                        </div>
                        <p className="text-sm text-gray-700">{source.excerpt || source.text || JSON.stringify(source)}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {response.result.related_topics && response.result.related_topics.length > 0 && (
          <div className="mt-6 pt-6 border-t border-gray-200">
            <h4 className="text-sm font-medium text-gray-700 mb-3">Related Topics</h4>
            <div className="flex flex-wrap gap-2">
              {response.result.related_topics.map((topic: string, idx: number) => (
                <span
                  key={idx}
                  className="px-3 py-1 bg-blue-50 text-blue-700 text-sm rounded-full border border-blue-200"
                >
                  {topic}
                </span>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function SearchHistory({ history, onSelectQuery }: { history: SearchHistoryItem[]; onSelectQuery: (query: string) => void }) {
  if (history.length === 0) {
    return (
      <div className="text-center py-8 text-gray-400">
        <Clock size={32} className="mx-auto mb-2 opacity-50" />
        <p className="text-sm">No search history yet</p>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {history.map((item, idx) => (
        <button
          key={idx}
          onClick={() => onSelectQuery(item.query)}
          className="w-full text-left p-3 rounded-lg hover:bg-white/80 transition-colors border border-transparent hover:border-[#4361ee]/30"
        >
          <div className="flex items-start gap-2">
            <Search size={14} className="text-gray-400 mt-1 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm text-gray-700 truncate">{item.query}</p>
              <p className="text-xs text-gray-400 mt-1">{formatTimestamp(item.timestamp)}</p>
            </div>
          </div>
        </button>
      ))}
    </div>
  )
}

function DocumentManager({ ragId }: { ragId: string }) {
  const { documents, loading, error, fetchDocuments, uploadDocument, removeDocuments } = useRAGKnowledgeBase()
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragActive, setDragActive] = useState(false)

  useEffect(() => {
    fetchDocuments(ragId)
  }, [ragId])

  const handleFileUpload = async (file: File) => {
    if (!file.type.includes('pdf')) {
      setUploadError('Only PDF files are supported')
      return
    }

    setUploading(true)
    setUploadError(null)
    setUploadSuccess(null)

    const result = await uploadDocument(ragId, file)

    if (result.success) {
      setUploadSuccess(`Successfully uploaded ${file.name}`)
      setTimeout(() => setUploadSuccess(null), 3000)
    } else {
      setUploadError(result.error || 'Upload failed')
    }

    setUploading(false)
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (files && files[0]) {
      handleFileUpload(files[0])
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true)
    } else if (e.type === 'dragleave') {
      setDragActive(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0])
    }
  }

  const handleDelete = async (fileName: string) => {
    if (confirm(`Delete ${fileName}?`)) {
      await removeDocuments(ragId, [fileName])
    }
  }

  return (
    <div className="space-y-6">
      {/* Upload Zone */}
      <div
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
          dragActive
            ? 'border-[#4361ee] bg-blue-50'
            : 'border-gray-300 hover:border-[#4361ee]/50'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf"
          onChange={handleFileSelect}
          className="hidden"
          disabled={uploading}
        />
        <Upload className="mx-auto mb-4 text-gray-400" size={48} />
        <h3 className="text-lg font-semibold text-gray-700 mb-2">
          {uploading ? 'Uploading...' : 'Upload Documents'}
        </h3>
        <p className="text-sm text-gray-500 mb-4">
          Drag and drop PDF files here, or click to browse
        </p>
        <Button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="bg-[#4361ee] hover:bg-[#3651de] text-white"
        >
          {uploading ? (
            <>
              <Loader2 className="animate-spin mr-2" size={16} />
              Processing...
            </>
          ) : (
            <>
              <Upload className="mr-2" size={16} />
              Select Files
            </>
          )}
        </Button>
      </div>

      {/* Status Messages */}
      {uploadError && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {uploadError}
        </div>
      )}
      {uploadSuccess && (
        <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg">
          {uploadSuccess}
        </div>
      )}

      {/* Documents List */}
      <div>
        <h3 className="text-lg font-semibold text-gray-700 mb-4">Your Documents</h3>
        {loading && !documents ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="animate-spin text-gray-400" size={32} />
          </div>
        ) : error ? (
          <div className="text-center py-8 text-red-500">
            <p>{error}</p>
          </div>
        ) : documents && documents.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {documents.map((doc, idx) => (
              <Card key={idx} className="hover:shadow-lg transition-shadow">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <FileText className="text-[#4361ee] flex-shrink-0 mt-1" size={20} />
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-gray-700 truncate text-sm">
                          {doc.fileName}
                        </p>
                        <p className="text-xs text-gray-500 mt-1">
                          {doc.uploadedAt ? formatTimestamp(doc.uploadedAt) : 'Unknown date'}
                        </p>
                        {doc.status && (
                          <span className={`inline-block mt-2 px-2 py-0.5 rounded-full text-xs ${
                            doc.status === 'active' ? 'bg-green-100 text-green-700' :
                            doc.status === 'processing' ? 'bg-yellow-100 text-yellow-700' :
                            'bg-gray-100 text-gray-700'
                          }`}>
                            {doc.status}
                          </span>
                        )}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(doc.fileName)}
                      className="text-gray-400 hover:text-red-500 flex-shrink-0"
                    >
                      <Trash2 size={16} />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="text-center py-8 text-gray-400">
            <Database size={32} className="mx-auto mb-2 opacity-50" />
            <p className="text-sm">No documents uploaded yet</p>
          </div>
        )}
      </div>
    </div>
  )
}

// Main App Component
export default function Home() {
  const [currentView, setCurrentView] = useState<'search' | 'documents'>('search')
  const [query, setQuery] = useState('')
  const [response, setResponse] = useState<AgentResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [searchHistory, setSearchHistory] = useState<SearchHistoryItem[]>([])

  const handleSearch = async (searchQuery: string) => {
    setQuery(searchQuery)
    setLoading(true)
    setResponse(null)

    try {
      const result = await callAIAgent(searchQuery, AGENT_ID)

      if (result.success) {
        const agentResponse = result.response as AgentResponse
        setResponse(agentResponse)

        // Add to history
        const historyItem: SearchHistoryItem = {
          query: searchQuery,
          timestamp: new Date().toISOString(),
          response: agentResponse,
        }
        setSearchHistory(prev => [historyItem, ...prev.slice(0, 9)])
      } else {
        // Handle error response
        setResponse({
          status: 'error',
          result: {
            answer: result.error || 'Search failed. Please try again.',
            sources: [],
            confidence: 0,
            relevant_chunks_count: 0,
            related_topics: [],
          },
        })
      }
    } catch (error) {
      setResponse({
        status: 'error',
        result: {
          answer: 'Network error. Please check your connection and try again.',
          sources: [],
          confidence: 0,
          relevant_chunks_count: 0,
          related_topics: [],
        },
      })
    } finally {
      setLoading(false)
    }
  }

  const handleCopyAnswer = (text: string) => {
    navigator.clipboard.writeText(text).catch(() => {
      // Fallback for iframe-blocked clipboard
      const textarea = document.createElement('textarea')
      textarea.value = text
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
    })
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1a1a2e] via-[#16213e] to-[#0f3460]">
      {/* Header */}
      <header className="border-b border-white/10 bg-[#1a1a2e]/50 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-[#4361ee] to-[#3651de] flex items-center justify-center">
                <Sparkles className="text-white" size={20} />
              </div>
              <div>
                <h1 className="text-xl font-bold text-white">KnowledgeSeek AI</h1>
                <p className="text-xs text-gray-400">Intelligent Document Search</p>
              </div>
            </div>
            <nav className="flex gap-2">
              <Button
                variant={currentView === 'search' ? 'default' : 'ghost'}
                onClick={() => setCurrentView('search')}
                className={currentView === 'search' ? 'bg-[#4361ee] hover:bg-[#3651de]' : 'text-gray-300 hover:text-white hover:bg-white/10'}
              >
                <Search className="mr-2" size={16} />
                Search
              </Button>
              <Button
                variant={currentView === 'documents' ? 'default' : 'ghost'}
                onClick={() => setCurrentView('documents')}
                className={currentView === 'documents' ? 'bg-[#4361ee] hover:bg-[#3651de]' : 'text-gray-300 hover:text-white hover:bg-white/10'}
              >
                <BookOpen className="mr-2" size={16} />
                Documents
              </Button>
            </nav>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {currentView === 'search' ? (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            {/* Search History Sidebar */}
            <div className="lg:col-span-1 order-2 lg:order-1">
              <Card className="bg-white/5 backdrop-blur border-white/10">
                <CardHeader>
                  <CardTitle className="text-white text-sm flex items-center gap-2">
                    <Clock size={16} />
                    Recent Searches
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <SearchHistory history={searchHistory} onSelectQuery={handleSearch} />
                </CardContent>
              </Card>
            </div>

            {/* Main Search Area */}
            <div className="lg:col-span-3 order-1 lg:order-2 space-y-6">
              {/* Search Bar */}
              <div className="flex justify-center">
                <div className="w-full max-w-3xl">
                  <SearchBar onSearch={handleSearch} loading={loading} />
                </div>
              </div>

              {/* Loading State */}
              {loading && (
                <Card className="bg-white border-2 border-gray-100">
                  <CardContent className="p-12">
                    <div className="flex flex-col items-center justify-center gap-4">
                      <Loader2 className="animate-spin text-[#4361ee]" size={48} />
                      <p className="text-gray-500">Searching your knowledge base...</p>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Results */}
              {!loading && response && (
                <AnswerCard response={response} onCopy={handleCopyAnswer} />
              )}

              {/* Empty State */}
              {!loading && !response && (
                <div className="text-center py-16">
                  <div className="w-16 h-16 rounded-full bg-[#4361ee]/10 flex items-center justify-center mx-auto mb-4">
                    <Search className="text-[#4361ee]" size={32} />
                  </div>
                  <h2 className="text-2xl font-semibold text-white mb-2">
                    Search Your Knowledge Base
                  </h2>
                  <p className="text-gray-400 max-w-md mx-auto">
                    Ask questions about your documents and get instant, intelligent answers powered by AI.
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          // Document Management View
          <div className="max-w-5xl mx-auto">
            <DocumentManager ragId={RAG_ID} />
          </div>
        )}
      </main>
    </div>
  )
}
