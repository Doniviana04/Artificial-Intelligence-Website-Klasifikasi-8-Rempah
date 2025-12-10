"use client";
import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface ChatMessage {
  id: string;
  type: 'user' | 'ai';
  content: string;
  timestamp: Date;
}

export default function Home() {
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState("");
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [userInput, setUserInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraPermission, setCameraPermission] = useState<PermissionState | null>(null);
  const [isCheckingPermission, setIsCheckingPermission] = useState(false);
  const [showFocusArea, setShowFocusArea] = useState(true);
  const [capturing, setCapturing] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const videoContainerRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // =============== PERMISSION & ENVIRONMENT CHECK ===============
  useEffect(() => {
    checkEnvironmentAndPermissions();
  }, []);

  const checkEnvironmentAndPermissions = async () => {
    const isLocalhost = window.location.hostname === 'localhost' || 
                       window.location.hostname === '127.0.0.1';
    
    if (!isLocalhost) {
      console.warn('Not on localhost - camera might not work');
    }

    await checkCameraPermissionStatus();
  };

  const checkCameraPermissionStatus = async () => {
    try {
      if (navigator.permissions && navigator.permissions.query) {
        const permission = await navigator.permissions.query({ name: 'camera' as PermissionName });
        setCameraPermission(permission.state);
        
        permission.onchange = () => {
          setCameraPermission(permission.state);
        };
      }
    } catch (err) {
      console.log('Permission API not available');
    }
  };

  // =============== CAMERA FUNCTIONS ===============
  const startCamera = async () => {
    try {
      setIsCheckingPermission(true);
      setCameraError("");
      setError("");

      await stopCamera();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Browser tidak mendukung akses kamera');
      }

      let stream: MediaStream;
      
      try {
        stream = await navigator.mediaDevices.getUserMedia({ 
          video: { 
            facingMode: 'environment',
            width: { ideal: 1280 },
            height: { ideal: 720 }
          } 
        });
      } catch (simpleError) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment' }
          });
        } catch (envError) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: 'user' }
            });
          } catch (userError) {
            stream = await navigator.mediaDevices.getUserMedia({
              video: true
            });
          }
        }
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        
        videoRef.current.onloadedmetadata = () => {
          videoRef.current?.play().catch(playError => {
            console.log('Auto-play failed:', playError);
          });
        };

        videoRef.current.onplaying = () => {
          console.log('Video is playing, camera is active');
        };
      }

      streamRef.current = stream;
      setCameraActive(true);
      setCameraError("");
      setShowFocusArea(true);
      
      await checkCameraPermissionStatus();

    } catch (err: any) {
      console.error('Camera access failed:', err);
      handleCameraError(err);
    } finally {
      setIsCheckingPermission(false);
    }
  };

  const handleCameraError = (err: any) => {
    let errorMessage = "Tidak dapat mengakses kamera";
    
    if (err.name === 'NotAllowedError' || err.message?.includes('Permission denied')) {
      errorMessage = `
Izin kamera ditolak. Silakan:

1. KLIK IKON GEMBOK/LENS di address bar browser
2. PILIH "Allow" untuk akses kamera  
3. REFRESH halaman ini (F5)
4. COBA lagi tombol "Hidupkan Kamera"

Atau buka: chrome://settings/content/camera
dan pastikan localhost:3000 diizinkan
      `;
    } else if (err.name === 'NotFoundError' || err.name === 'OverconstrainedError') {
      errorMessage = "Kamera tidak ditemukan. Pastikan kamera tersedia dan tidak sedang digunakan aplikasi lain.";
    } else if (err.name === 'NotSupportedError') {
      errorMessage = "Browser tidak mendukung akses kamera. Gunakan Chrome, Firefox, atau Edge terbaru.";
    } else if (err.name === 'NotReadableError') {
      errorMessage = "Kamera sedang digunakan oleh aplikasi lain. Tutup aplikasi lain yang menggunakan kamera.";
    } else {
      errorMessage = `Error: ${err.message || 'Tidak dapat mengakses kamera'}`;
    }
    
    setCameraError(errorMessage);
    setCameraActive(false);
  };

  const stopCamera = async () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
        track.stop();
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setShowFocusArea(false);
  };

  const capturePhoto = async () => {
    if (!videoRef.current || !cameraActive || !streamRef.current) {
      setCameraError("Kamera belum aktif");
      return;
    }

    if (capturing) return;
    
    setCapturing(true);
    
    try {
      // Sembunyikan overlay sementara untuk mengambil gambar
      setShowFocusArea(false);
      
      // Tunggu sebentar untuk memastikan overlay tidak terekam
      await new Promise(resolve => setTimeout(resolve, 100));

      const canvas = document.createElement('canvas');
      const video = videoRef.current;
      
      // Tunggu sampai video benar-benar siap
      if (video.readyState !== video.HAVE_ENOUGH_DATA) {
        await new Promise(resolve => {
          video.oncanplay = resolve;
          setTimeout(resolve, 500);
        });
      }
      
      // Dimensi video
      const videoWidth = video.videoWidth;
      const videoHeight = video.videoHeight;
      
      console.log('Video dimensions:', videoWidth, videoHeight);
      
      if (videoWidth === 0 || videoHeight === 0) {
        throw new Error('Video belum siap atau tidak memiliki dimensi yang valid');
      }
      
      // Ukuran area fokus (70% dari dimensi terkecil)
      const focusAreaPercentage = 0.7;
      const focusSize = Math.min(videoWidth, videoHeight) * focusAreaPercentage;
      
      // Posisi tengah area fokus
      const focusX = (videoWidth - focusSize) / 2;
      const focusY = (videoHeight - focusSize) / 2;
      
      // Atur ukuran canvas sesuai area fokus
      canvas.width = focusSize;
      canvas.height = focusSize;
      
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Cannot get canvas context');
      }
      
      // Clear canvas dengan warna putih sebagai fallback
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      
      // Gambar hanya area fokus ke canvas
      ctx.drawImage(
        video, 
        focusX,              // source x
        focusY,              // source y
        focusSize,           // source width
        focusSize,           // source height
        0,                   // destination x
        0,                   // destination y
        focusSize,           // destination width
        focusSize            // destination height
      );
      
      // Debug: Simpan canvas ke gambar untuk testing
      // const debugImg = document.createElement('img');
      // debugImg.src = canvas.toDataURL('image/jpeg');
      // document.body.appendChild(debugImg);
      
      // Konversi ke blob dengan kualitas tinggi
      return new Promise<void>((resolve) => {
        canvas.toBlob(
          (blob) => {
            if (blob) {
              const file = new File([blob], "camera_capture.jpg", { 
                type: "image/jpeg",
                lastModified: Date.now()
              });
              
              console.log('Foto berhasil diambil:', {
                fileSize: blob.size,
                fileName: file.name,
                focusArea: `${focusSize}x${focusSize}px`
              });
              
              // Bersihkan preview sebelumnya jika ada
              if (preview) {
                URL.revokeObjectURL(preview);
              }
              
              const newPreviewUrl = URL.createObjectURL(blob);
              setImage(file);
              setPreview(newPreviewUrl);
              setShowCameraModal(false);
              stopCamera();
              setCameraError("");
              setError("");
              
              // Auto-analyze setelah capture
              setTimeout(() => {
                analyzeImage();
              }, 500);
              
            } else {
              setCameraError("Gagal membuat file gambar");
            }
            resolve();
          },
          'image/jpeg',
          0.85 // Kualitas tinggi
        );
      });
      
    } catch (err: any) {
      console.error('Error capturing photo:', err);
      setCameraError("Error mengambil foto: " + (err.message || 'Unknown error'));
    } finally {
      setCapturing(false);
      setShowFocusArea(true);
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopCamera();
      // Cleanup preview URLs
      if (preview) {
        URL.revokeObjectURL(preview);
      }
    };
  }, []);

  // Reset when modal closes
  useEffect(() => {
    if (!showCameraModal) {
      stopCamera();
    }
  }, [showCameraModal]);

  // =============== UPLOAD & CHAT FUNCTIONS ===============
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    setError("");
    
    const files = e.dataTransfer.files;
    if (files && files[0]) {
      handleFile(files[0]);
    }
  };

  const handleFile = (file: File) => {
    // Cleanup previous preview
    if (preview) {
      URL.revokeObjectURL(preview);
    }
    
    if (!file.type.match("image.*")) {
      setError("Harap upload file gambar (JPG, PNG, JPEG, WEBP)");
      return;
    }
    
    if (file.size > 5 * 1024 * 1024) {
      setError("Ukuran file harus kurang dari 5MB");
      return;
    }
    
    setImage(file);
    const newPreviewUrl = URL.createObjectURL(file);
    setPreview(newPreviewUrl);
    setError("");
    setResult("");
    setChatHistory([]);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  };

  const analyzeImage = async () => {
    if (!image) {
      setError("Harap pilih gambar terlebih dahulu!");
      return;
    }

    setLoading(true);
    setResult("");
    setChatHistory([]);
    setError("");

    const formData = new FormData();
    formData.append("image", image);

    try {
      const res = await fetch("http://localhost:5000/predict", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) throw new Error(`Server error: ${res.status}`);
      const data = await res.json();
      if (data.error) throw new Error(data.error);

      setResult(data.prediction);
      await askHerbalChatbot(
        `Berikan informasi lengkap tentang ${data.prediction} termasuk manfaat kesehatan, cara pengolahan, dan tips penggunaan`,
        data.prediction,
        true
      );

    } catch (error) {
      setError(error instanceof Error ? error.message : "Error processing image");
    } finally {
      setLoading(false);
    }
  };

  const askHerbalChatbot = async (message: string, spice: string, isInitial: boolean = false) => {
    setLoadingChat(true);
    if (!isInitial) {
      const userMessage: ChatMessage = {
        id: Date.now().toString(),
        type: 'user',
        content: message,
        timestamp: new Date()
      };
      setChatHistory(prev => [...prev, userMessage]);
    }

    try {
      const chatRes = await fetch("http://localhost:5000/chat-herbal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, detected_spice: spice }),
      });

      if (!chatRes.ok) throw new Error(`Chat server error: ${chatRes.status}`);
      const chatData = await chatRes.json();

      const aiMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        type: 'ai',
        content: chatData.reply,
        timestamp: new Date()
      };

      setChatHistory(prev => isInitial ? [aiMessage] : [...prev, aiMessage]);
    } catch (error) {
      const errorMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        type: 'ai',
        content: "Maaf, saya sedang mengalami gangguan. Silakan coba lagi nanti.",
        timestamp: new Date()
      };
      setChatHistory(prev => isInitial ? [errorMessage] : [...prev, errorMessage]);
    } finally {
      setLoadingChat(false);
    }
  };

  const handleChatSubmit = () => {
    if (!userInput.trim() || !result) return;
    askHerbalChatbot(userInput, result);
    setUserInput("");
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleChatSubmit();
    }
  };

  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [chatHistory, loadingChat]);

  useEffect(() => {
    if (image) {
      setResult("");
      setChatHistory([]);
    }
  }, [image]);

  const quickQuestions = [
    `Apa manfaat kesehatan ${result}?`,
    `Bagaimana cara mengolah ${result}?`,
    `Ada efek samping ${result}?`,
    `Berapa dosis aman ${result}?`,
    `Bagaimana cara menyimpan ${result}?`,
  ];

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString('id-ID', { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  };

  // Clear all data
  const clearAll = () => {
    if (preview) {
      URL.revokeObjectURL(preview);
    }
    setPreview(null);
    setImage(null);
    setResult("");
    setChatHistory([]);
    setError("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-emerald-50/30">
      {/* Header */}
      <motion.header 
        initial={{ y: -50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5 }}
        className="bg-white/80 backdrop-blur-lg border-b border-slate-200/60 sticky top-0 z-50"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-emerald-500 to-cyan-600 rounded-xl flex items-center justify-center shadow-lg">
                <span className="text-white font-bold text-lg">🌿</span>
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900">HerbalAI Detector</h1>
                <p className="text-slate-500 text-sm">AI-powered herbal identification</p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-slate-500">
              <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
              <span className="text-sm">System Online</span>
            </div>
          </div>
        </div>
      </motion.header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Error Message */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="mb-6 bg-red-50 border border-red-200 text-red-700 px-6 py-4 rounded-2xl"
            >
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 bg-red-500 rounded-full flex items-center justify-center flex-shrink-0">
                  <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </div>
                <p className="font-medium">{error}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Hero Section */}
        <motion.div 
          className="text-center mb-12"
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <div className="inline-flex items-center gap-2 bg-white/80 backdrop-blur-sm text-emerald-700 px-6 py-3 rounded-full text-sm font-medium mb-6 border border-emerald-200/60 shadow-sm">
            <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
            AI Powered • Real Time Detection • Camera Support
          </div>
          
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-slate-900 mb-6">
            Identifikasi
            <span className="bg-gradient-to-r from-emerald-600 to-cyan-600 bg-clip-text text-transparent"> Rempah </span>
            dengan AI
          </h1>
          
          <p className="text-xl text-slate-600 max-w-3xl mx-auto leading-relaxed">
            Upload gambar rempah tradisional atau gunakan kamera untuk identifikasi instan
          </p>
        </motion.div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left Column - Upload Section */}
          <div className="lg:col-span-5 space-y-6">
            {/* Upload Card */}
            <motion.div 
              initial={{ opacity: 0, x: -30 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="bg-white/80 backdrop-blur-sm rounded-2xl p-6 border border-slate-200/60 shadow-sm"
            >
              <div className="flex justify-between items-center mb-4">
                <div className="text-center flex-1">
                  <div className="w-16 h-16 bg-gradient-to-br from-emerald-500 to-cyan-600 rounded-2xl flex items-center justify-center shadow-lg mx-auto mb-2">
                    <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
                  
                  <h3 className="text-xl font-semibold text-slate-900 mb-1">
                    Upload Gambar Rempah
                  </h3>
                  <p className="text-slate-500 text-sm">
                    Format: JPG, PNG, JPEG, WEBP • Maks. 5MB
                  </p>
                </div>
                
                {(preview || result) && (
                  <motion.button
                    onClick={clearAll}
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="text-slate-400 hover:text-red-500 transition-colors duration-200 p-2 rounded-lg hover:bg-red-50"
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    title="Clear all"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </motion.button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 mb-4">
                <motion.button
                  onClick={() => fileInputRef.current?.click()}
                  className="bg-white border border-slate-300 text-slate-700 px-3 py-2 rounded-xl hover:border-emerald-400 hover:bg-slate-50 transition-all duration-200 font-medium flex items-center justify-center gap-2"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                  Upload File
                </motion.button>

                <motion.button
                  onClick={() => setShowCameraModal(true)}
                  className="bg-emerald-500 text-white px-3 py-2 rounded-xl hover:bg-emerald-600 transition-all duration-200 font-medium flex items-center justify-center gap-2 shadow-lg"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  Gunakan Kamera
                </motion.button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />

              <motion.div
                className={`relative border-2 border-dashed rounded-xl p-6 text-center transition-all duration-300 cursor-pointer group ${
                  dragActive 
                    ? "border-emerald-500 bg-emerald-50/50" 
                    : "border-slate-300 hover:border-emerald-400 hover:bg-slate-50/50"
                }`}
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                whileHover={{ scale: 1.01 }}
              >
                <div className="space-y-3">
                  <div className="w-10 h-10 bg-emerald-100 rounded-lg flex items-center justify-center mx-auto group-hover:bg-emerald-200 transition-colors duration-300">
                    <svg className="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-slate-700 font-medium">Drag & drop gambar</p>
                    <p className="text-slate-500 text-sm mt-1">atau klik untuk memilih file</p>
                  </div>
                </div>
              </motion.div>

              {/* Preview Image */}
              <AnimatePresence>
                {preview && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.3 }}
                    className="mt-6"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="font-semibold text-slate-900">Preview Gambar:</h4>
                      <motion.button
                        onClick={clearAll}
                        className="text-slate-400 hover:text-red-500 transition-colors duration-200 text-sm flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-red-50"
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                        Hapus
                      </motion.button>
                    </div>
                    <motion.div 
                      className="relative rounded-xl overflow-hidden border border-slate-200 shadow-sm"
                      initial={{ scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.3 }}
                    >
                      <img
                        src={preview}
                        alt="Preview"
                        className="w-full h-48 object-cover"
                        onError={(e) => {
                          console.error('Error loading preview image');
                          e.currentTarget.src = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCIgdmlld0JveD0iMCAwIDIwMCAyMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9IjIwMCIgaGVpZ2h0PSIyMDAiIGZpbGw9IiNGNUY1RjUiLz48cGF0aCBkPSJNNTAgNzVMMTAwIDEyNUwxNTAgNzUiIHN0cm9rZT0iI0QxRDFEMSIgc3Ryb2tlLXdpZHRoPSIyIi8+PC9zdmc+';
                        }}
                      />
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>

            {/* Analyze Button */}
            <motion.button
              onClick={analyzeImage}
              disabled={loading || !image}
              className="w-full bg-gradient-to-r from-emerald-500 to-cyan-600 text-white font-semibold py-4 px-6 rounded-xl hover:from-emerald-600 hover:to-cyan-700 transition-all duration-300 shadow-lg disabled:opacity-50 disabled:cursor-not-allowed text-base relative overflow-hidden"
              whileHover={{ scale: loading ? 1 : 1.02 }}
              whileTap={{ scale: 0.98 }}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
            >
              <div className="flex items-center justify-center gap-2 relative z-10">
                {loading ? (
                  <>
                    <motion.div 
                      className="w-5 h-5 border-2 border-white border-t-transparent rounded-full"
                      animate={{ rotate: 360 }}
                      transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                    />
                    <span>Memproses Gambar...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                    <span>Analisis Rempah</span>
                  </>
                )}
              </div>
            </motion.button>

            {/* Features Section */}
            <motion.div 
              className="bg-white/80 backdrop-blur-sm rounded-2xl border border-slate-200/60 p-6"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.4 }}
            >
              <h3 className="text-lg font-semibold text-slate-900 mb-4 text-center">
                Fitur Unggulan
              </h3>
              <div className="grid grid-cols-1 gap-4">
                {[
                  {
                    title: "AI Powered",
                    description: "Teknologi kecerdasan buatan terbaru",
                    icon: "⚡"
                  },
                  {
                    title: "Real Time Detection",
                    description: "Identifikasi instan dan akurat",
                    icon: "⏱️"
                  },
                  {
                    title: "Camera Support",
                    description: "Ambil foto langsung dengan kamera",
                    icon: "📷"
                  }
                ].map((feature, index) => (
                  <motion.div
                    key={feature.title}
                    className="flex items-center gap-3 p-3 bg-white/60 rounded-xl border border-white/60 shadow-sm"
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.1 + 0.5 }}
                  >
                    <div className="w-10 h-10 bg-gradient-to-br from-emerald-500 to-cyan-600 rounded-xl flex items-center justify-center shadow-sm flex-shrink-0">
                      <span className="text-white text-sm">{feature.icon}</span>
                    </div>
                    <div>
                      <h4 className="font-medium text-slate-900 text-sm">{feature.title}</h4>
                      <p className="text-slate-600 text-xs mt-1">{feature.description}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </div>

          {/* Right Column - Results & Chat */}
          <div className="lg:col-span-7 space-y-6">
            {/* Results Section */}
            <AnimatePresence mode="wait">
              {!result && !chatHistory.length && (
                <motion.div
                  key="empty-state"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="bg-gradient-to-br from-slate-50 to-slate-100/50 rounded-2xl border border-slate-200/60 p-8 text-center"
                >
                  <div className="w-20 h-20 bg-slate-200/60 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <span className="text-3xl text-slate-400">💡</span>
                  </div>
                  <h3 className="text-xl font-semibold text-slate-700 mb-2">
                    Hasil akan muncul di sini
                  </h3>
                  <p className="text-slate-500">
                    Upload gambar rempah atau gunakan kamera, lalu klik "Analisis Rempah"
                  </p>
                </motion.div>
              )}

              {result && (
                <motion.div
                  key="result"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-gradient-to-br from-emerald-50 to-cyan-50/30 rounded-2xl border border-emerald-200/60 p-6"
                >
                  <div className="flex items-start gap-3 mb-4">
                    <div className="w-12 h-12 bg-gradient-to-br from-emerald-500 to-cyan-600 rounded-2xl flex items-center justify-center shadow-sm flex-shrink-0">
                      <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-slate-900">Identifikasi Berhasil</h3>
                      <p className="text-slate-600 text-sm">Rempah terdeteksi dengan akurasi tinggi</p>
                    </div>
                  </div>
                  
                  <div className="bg-white/80 rounded-xl p-4 border border-white/60">
                    <div className="text-center">
                      <span className="inline-block bg-emerald-100 text-emerald-800 text-xs font-medium px-3 py-1 rounded-full mb-3">
                        🌿 Rempah Ditemukan
                      </span>
                      <h2 className="text-2xl font-bold text-slate-900 capitalize bg-gradient-to-r from-emerald-600 to-cyan-600 bg-clip-text text-transparent">
                        {result}
                      </h2>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Chat Section */}
            <AnimatePresence>
              {(chatHistory.length > 0 || loadingChat) && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 20 }}
                  className="bg-white/80 backdrop-blur-sm rounded-2xl border border-slate-200/60 p-6 shadow-sm"
                >
                  <div className="flex items-center gap-3 mb-4">
                    <div className="relative">
                      <div className="w-12 h-12 bg-gradient-to-br from-slate-700 to-slate-900 rounded-2xl flex items-center justify-center shadow-sm">
                        <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                        </svg>
                      </div>
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-slate-900">HerbalBot Assistant</h3>
                      <p className="text-slate-500 text-sm">Online • AI Specialist</p>
                    </div>
                  </div>

                  <div ref={chatContainerRef} className="space-y-4 max-h-80 overflow-y-auto pr-2">
                    <AnimatePresence>
                      {chatHistory.map((message, index) => (
                        <motion.div
                          key={message.id}
                          initial={{ opacity: 0, x: message.type === 'user' ? 20 : -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: index * 0.1 }}
                          className={`flex gap-3 ${message.type === 'user' ? 'flex-row-reverse' : ''}`}
                        >
                          <div className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs ${
                            message.type === 'user' ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-600'
                          }`}>
                            {message.type === 'user' ? 'You' : 'AI'}
                          </div>
                          <div className={`rounded-xl p-3 flex-1 border max-w-[85%] ${
                            message.type === 'user' 
                              ? 'bg-emerald-500 text-white rounded-br-none border-emerald-200' 
                              : 'bg-slate-50 text-slate-700 rounded-tl-none border-slate-200/60'
                          }`}>
                            <div 
                              className="leading-relaxed whitespace-pre-wrap text-sm"
                              dangerouslySetInnerHTML={{ __html: message.content }}
                            />
                            <div className={`text-xs mt-1 ${message.type === 'user' ? 'text-emerald-100' : 'text-slate-500'}`}>
                              {formatTime(message.timestamp)}
                            </div>
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                    
                    {loadingChat && (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="flex gap-3"
                      >
                        <div className="flex-shrink-0 w-7 h-7 bg-slate-100 rounded-full flex items-center justify-center text-xs text-slate-600">
                          AI
                        </div>
                        <div className="bg-slate-50 rounded-xl rounded-tl-none p-3 flex-1 border border-slate-200/60">
                          <div className="flex items-center gap-2 text-slate-500 text-sm">
                            <div className="flex gap-1">
                              {[0, 1, 2].map((i) => (
                                <motion.div
                                  key={i}
                                  className="w-1.5 h-1.5 bg-slate-400 rounded-full"
                                  animate={{ y: [0, -3, 0] }}
                                  transition={{ 
                                    duration: 0.6, 
                                    repeat: Infinity, 
                                    delay: i * 0.2 
                                  }}
                                />
                              ))}
                            </div>
                            <span>HerbalBot sedang menulis...</span>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </div>

                  {chatHistory.length > 0 && !loadingChat && (
                    <motion.div 
                      className="mt-4"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                    >
                      <p className="text-sm font-medium text-slate-600 mb-2">Pertanyaan cepat:</p>
                      <div className="flex flex-wrap gap-2">
                        {quickQuestions.map((question, index) => (
                          <motion.button
                            key={index}
                            onClick={() => askHerbalChatbot(question, result)}
                            className="bg-white border border-slate-200 text-slate-700 px-3 py-1.5 rounded-lg text-xs hover:bg-slate-50 hover:border-slate-300 transition-all duration-200"
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                            initial={{ opacity: 0, scale: 0 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ delay: index * 0.1 }}
                          >
                            {question}
                          </motion.button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Chat Input */}
            <AnimatePresence>
              {result && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-white/80 backdrop-blur-sm rounded-xl border border-slate-200/60 p-4 shadow-sm"
                >
                  <label className="block font-medium text-slate-900 mb-3 text-sm">
                    💬 Tanya lebih lanjut tentang <span className="text-emerald-600">{result}</span>
                  </label>
                  <div className="flex gap-2">
                    <div className="flex-grow relative">
                      <textarea
                        value={userInput}
                        onChange={(e) => setUserInput(e.target.value)}
                        onKeyPress={handleKeyPress}
                        placeholder={`Contoh: Bagaimana cara mengolah ${result}?`}
                        rows={2}
                        className="w-full border border-slate-300 p-3 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 placeholder:text-slate-400 bg-white text-slate-700 text-sm resize-none transition-all duration-200"
                      />
                      <div className="absolute bottom-2 right-2 text-slate-400 text-xs">
                        ⏎ Enter untuk kirim
                      </div>
                    </div>
                    <motion.button
                      onClick={handleChatSubmit}
                      disabled={!userInput.trim() || loadingChat}
                      className="bg-emerald-500 text-white px-4 py-3 rounded-lg hover:bg-emerald-600 transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed font-medium min-w-[80px] h-fit self-end flex items-center gap-1 text-sm"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
                      </svg>
                      Kirim
                    </motion.button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </main>

      {/* Camera Modal */}
      <AnimatePresence>
        {showCameraModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ type: "spring", stiffness: 100, damping: 15 }}
              className="bg-white/90 backdrop-blur-sm rounded-2xl p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h3 className="text-2xl font-bold text-slate-900">Ambil Foto dengan Kamera</h3>
                  <p className="text-slate-600 text-sm mt-1">
                    {cameraActive 
                      ? "Posisikan rempah di dalam area fokus. Hanya area dalam kotak yang akan diambil."
                      : "Hidupkan kamera untuk mengambil foto"
                    }
                  </p>
                </div>
                <motion.button
                  onClick={() => {
                    setShowCameraModal(false);
                    stopCamera();
                  }}
                  className="p-2 hover:bg-slate-100 rounded-xl transition-all duration-200 text-slate-500 hover:text-slate-700"
                  whileHover={{ scale: 1.1, rotate: 90 }}
                  whileTap={{ scale: 0.9 }}
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </motion.button>
              </div>

              {/* Camera Preview dengan Focus Area */}
              <motion.div 
                className="relative bg-slate-900 rounded-xl overflow-hidden aspect-video mb-6 border-4 border-slate-200 shadow-lg"
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.2 }}
                ref={videoContainerRef}
              >
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                  style={{ transform: 'scaleX(-1)' }}
                />

                {/* Focus Area */}
                {cameraActive && showFocusArea && !capturing && (
                  <motion.div 
                    className="absolute inset-0 flex items-center justify-center"
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ delay: 0.3, type: "spring", stiffness: 100 }}
                  >
                    <div className="relative w-64 h-64 md:w-80 md:h-80">
                      {/* Informasi ukuran */}
                      <div className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-black/70 text-white px-3 py-1 rounded-full text-xs whitespace-nowrap">
                        📸 Area yang akan diambil
                      </div>
                      
                      {/* Border focus area */}
                      <div className="absolute inset-0 border-2 border-white/60 rounded-lg"></div>
                      
                      {/* Corner indicators */}
                      <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-emerald-400 rounded-tl-lg"></div>
                      <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-emerald-400 rounded-tr-lg"></div>
                      <div className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-emerald-400 rounded-bl-lg"></div>
                      <div className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-emerald-400 rounded-br-lg"></div>
                      
                      {/* Center alignment guides */}
                      <div className="absolute top-1/2 left-0 right-0 h-px bg-emerald-400/30"></div>
                      <div className="absolute left-1/2 top-0 bottom-0 w-px bg-emerald-400/30"></div>
                      
                      {/* Center dot */}
                      <motion.div 
                        className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-3 h-3 bg-emerald-400 rounded-full shadow-lg shadow-emerald-400/50"
                        animate={{ scale: [1, 1.2, 1] }}
                        transition={{ duration: 2, repeat: Infinity }}
                      />
                    </div>
                  </motion.div>
                )}

                {capturing && (
                  <motion.div 
                    className="absolute inset-0 flex items-center justify-center bg-emerald-500/20"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                  >
                    <div className="text-center">
                      <motion.div 
                        className="w-16 h-16 bg-white rounded-full flex items-center justify-center mx-auto mb-3"
                        animate={{ scale: [1, 1.2, 1] }}
                        transition={{ duration: 0.5 }}
                      >
                        <svg className="w-8 h-8 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                      </motion.div>
                      <p className="text-white font-semibold">Mengambil foto...</p>
                    </div>
                  </motion.div>
                )}

                {!cameraActive && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-800/90">
                    <div className="text-center text-white">
                      <div className="w-20 h-20 bg-slate-700 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-lg">
                        <svg className="w-10 h-10 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                      </div>
                      <p className="font-semibold mb-1">Kamera Belum Aktif</p>
                      <p className="text-slate-300 text-sm">Klik tombol "Hidupkan Kamera" untuk memulai</p>
                    </div>
                  </div>
                )}

                {/* Camera Overlay */}
                {cameraActive && !capturing && (
                  <div className="absolute bottom-3 left-3 bg-black/70 text-white px-3 py-1 rounded-full text-xs flex items-center gap-1">
                    <div className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse"></div>
                    📷 Live • Area fokus aktif
                  </div>
                )}
              </motion.div>

              {/* Camera Controls */}
              <div className="flex flex-col items-center gap-4">
                <div className="flex justify-center gap-3 w-full">
                  {!cameraActive ? (
                    <motion.button
                      onClick={startCamera}
                      disabled={isCheckingPermission}
                      className="bg-gradient-to-r from-emerald-500 to-cyan-600 hover:from-emerald-600 hover:to-cyan-700 text-white font-bold py-3 px-8 rounded-xl flex items-center gap-2 shadow-lg transition-all duration-300 disabled:opacity-50"
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                    >
                      {isCheckingPermission ? (
                        <>
                          <motion.div 
                            className="w-4 h-4 border-2 border-white border-t-transparent rounded-full"
                            animate={{ rotate: 360 }}
                            transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                          />
                          Memulai Kamera...
                        </>
                      ) : (
                        <>
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                          Hidupkan Kamera
                        </>
                      )}
                    </motion.button>
                  ) : (
                    <div className="flex flex-col items-center gap-4">
                      <div className="flex items-center gap-4">
                        <motion.button
                          onClick={stopCamera}
                          className="bg-slate-500 hover:bg-slate-600 text-white font-semibold py-2 px-4 rounded-xl flex items-center gap-1 transition-all duration-200 text-sm"
                          whileHover={{ scale: 1.05 }}
                          whileTap={{ scale: 0.95 }}
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 10a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />
                          </svg>
                          Berhenti
                        </motion.button>

                        <motion.button
                          onClick={capturePhoto}
                          disabled={capturing}
                          className="bg-white border-4 border-white rounded-full w-16 h-16 shadow-xl relative"
                          whileHover={{ scale: capturing ? 1 : 1.1 }}
                          whileTap={{ scale: 0.9 }}
                          animate={capturing ? {} : {
                            scale: [1, 1.05, 1],
                            boxShadow: [
                              "0 20px 40px -12px rgba(0, 0, 0, 0.25)",
                              "0 25px 50px -12px rgba(239, 68, 68, 0.3)",
                              "0 20px 40px -12px rgba(0, 0, 0, 0.25)"
                            ]
                          }}
                          transition={{ 
                            duration: 2,
                            repeat: Infinity,
                            repeatType: "reverse"
                          }}
                        >
                          <div className="w-12 h-12 bg-red-500 rounded-full flex items-center justify-center mx-auto shadow-inner">
                            <div className="w-8 h-8 bg-red-600 rounded-full border-2 border-white"></div>
                          </div>
                          {capturing && (
                            <div className="absolute inset-0 bg-white/50 rounded-full flex items-center justify-center">
                              <motion.div 
                                className="w-6 h-6 border-2 border-red-600 border-t-transparent rounded-full"
                                animate={{ rotate: 360 }}
                                transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                              />
                            </div>
                          )}
                        </motion.button>

                        <motion.button
                          onClick={() => setShowFocusArea(!showFocusArea)}
                          className="bg-blue-500 hover:bg-blue-600 text-white font-semibold py-2 px-4 rounded-xl flex items-center gap-1 transition-all duration-200 text-sm"
                          whileHover={{ scale: 1.05 }}
                          whileTap={{ scale: 0.95 }}
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5v-4m0 4h-4m4 0l-5-5" />
                          </svg>
                          {showFocusArea ? 'Sembunyikan' : 'Tampilkan'} Fokus
                        </motion.button>
                      </div>
                      
                      {/* Capture Info */}
                      <div className="text-center text-sm text-slate-600 bg-slate-50 px-4 py-2 rounded-lg">
                        <p className="font-medium">📸 Hanya area dalam kotak fokus yang akan diambil</p>
                        <p className="text-xs text-slate-500 mt-1">Posisikan rempah di tengah untuk hasil terbaik</p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Tips */}
                <div className="text-center text-slate-600 text-xs space-y-1">
                  <p>💡 Posisikan rempah di dalam kotak fokus untuk hasil terbaik</p>
                  <p>📷 Pastikan pencahayaan cukup dan gambar tidak blur</p>
                  <p>🎯 Hanya area dalam kotak yang akan disimpan sebagai gambar</p>
                </div>
              </div>

              {/* Error Message */}
              <AnimatePresence>
                {cameraError && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm"
                  >
                    <div className="flex items-start gap-2">
                      <svg className="w-4 h-4 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <div>
                        <p className="font-medium mb-1">Gagal mengakses kamera</p>
                        <p className="opacity-90">{cameraError}</p>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Footer */}
      <footer className="bg-white/80 backdrop-blur-lg border-t border-slate-200/60 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="text-center text-slate-500">
            <p className="text-sm">
              © 2025 HerbalAI Detector • Identifikasi rempah tradisional
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}