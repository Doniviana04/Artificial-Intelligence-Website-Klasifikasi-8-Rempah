from flask import Flask, request, jsonify
from tensorflow.keras.models import load_model
from tensorflow.keras.preprocessing.image import load_img, img_to_array
import numpy as np
import os
from flask_cors import CORS
import base64

# =========================================
# FLASK SETUP
# =========================================
app = Flask(__name__)
CORS(app)

# =========================================
# LOAD MODEL
# =========================================
MODEL_PATH = "model_rempah.h5"
model = load_model(MODEL_PATH)

CLASS_NAMES = [
    'bawang merah','bawang putih','cengkeh',
    'jahe','kayu manis','kencur','kunyit','lengkuas'
]


# =========================================
# FUNCTION: IMAGE PREDICT
# =========================================
def predict_image(image_path):
    img = load_img(image_path, target_size=(224, 224))
    img_array = img_to_array(img) / 255.0
    img_array = np.expand_dims(img_array, 0)

    pred = model.predict(img_array)
    idx = np.argmax(pred)
    return CLASS_NAMES[idx]


# =========================================
# GEMINI SETUP
# =========================================
import google.generativeai as genai
genai.configure(api_key="AIzaSyAISU3BDeHxv0dSgvSMBldigOl2L2iO3iw")

MODEL = genai.GenerativeModel("gemini-2.0-flash")


# =========================================
# BUILD DYNAMIC PROMPT
# =========================================
def build_dynamic_prompt(detected_spice, user_message):
    bold_spice = f"<b>{detected_spice}</b>"

    title_list = [
        "Manfaat Herbal",
        "Khasiat",
        "Cara Pengolahan",
        "Olahan Tradisional"
    ]

    title_rules = "\n".join([
        f"- Judul yang mengandung '{title}' harus dalam format HTML bold."
        for title in title_list
    ])

    prompt = f"""
Kamu adalah HerbalBot, pakar rempah-rempah dan jamu tradisional.

Rempah yang terdeteksi dari gambar adalah: {bold_spice}.

Instruksi format:
1. Judul-judul berikut harus selalu ditulis dalam format HTML bold:
{title_rules}

2. Setiap kali kamu menyebut rempah yang terdeteksi ("{detected_spice}"), 
   kamu harus menuliskannya sebagai: {bold_spice}

3. Jika kamu menyebut rempah lain, jangan dibold.

4. Gunakan bullet point (•) untuk daftar bahan, manfaat, langkah, atau olahan.

Pertanyaan user: "{user_message}"
"""
    return prompt


# =========================================
# CHAT SYSTEM
# =========================================
def herbal_chat(user_message, detected_spice=None):

    known_spices = [
        'bawang merah','bawang putih','cengkeh',
        'jahe','kayu manis','kencur','kunyit','lengkuas'
    ]

    # CEK apakah user membahas rempah lain
    if detected_spice:
        spice_lower = detected_spice.lower()
        for spice in known_spices:
            if spice != spice_lower and spice in user_message.lower():
                return (
                    f"Saya mendeteksi bahwa gambar adalah <b>{detected_spice}</b>.<br>"
                    f"Jika Anda ingin membahas <b>{spice}</b>, silakan upload gambar baru dahulu."
                )

    # CEK TOPIK PERTANYAAN
    classifier_prompt = f"""
Tentukan apakah pertanyaan berikut berkaitan dengan rempah, herbal, atau jamu.

Jika relevan, jawab: YA
Jika tidak relevan, jawab: TIDAK

Pertanyaan: "{user_message}"
    """

    check = MODEL.generate_content(classifier_prompt).text.strip().upper()
    if "TIDAK" in check:
        return "Saya hanya bisa menjawab pertanyaan seputar rempah-rempah dan jamu."

    final_prompt = build_dynamic_prompt(detected_spice, user_message)
    response = MODEL.generate_content(final_prompt)

    return response.text


# =========================================
# ROUTES
# =========================================
@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "message": "API connected successfully!",
        "status": "running",
        "endpoint_predict": "/predict",
        "endpoint_chat": "/chat-herbal",
        # "endpoint_camera_upload": "/camera-upload",
        # "endpoint_camera_base64": "/camera-base64"
    })


# =========================================
# UPLOAD FILE (MANUAL)
# =========================================
@app.route("/predict", methods=["POST"])
def predict():
    if "image" not in request.files:
        return jsonify({"error": "no image uploaded"}), 400

    file = request.files["image"]
    img_path = "static/upload.jpg"
    file.save(img_path)

    result = predict_image(img_path)
    return jsonify({"prediction": result, "image_url": img_path})


# =========================================
# UPLOAD CAMERA (FILE BLOB)
# =========================================
# @app.route("/camera-upload", methods=["POST"])
# def camera_upload():
#     if "image" not in request.files:
#         return jsonify({"error": "No image received from camera"}), 400

#     file = request.files["image"]
#     img_path = "static/camera_capture.jpg"
#     file.save(img_path)

#     result = predict_image(img_path)

#     return jsonify({
#         "prediction": result,
#         "image_url": img_path
#     })


# =========================================
# UPLOAD CAMERA BASE64
# =========================================
# @app.route("/camera-base64", methods=["POST"])
# def camera_base64():
#     data = request.json
#     img_base64 = data.get("image_base64")

#     if not img_base64:
#         return jsonify({"error": "No base64 image received"}), 400

#     if "," in img_base64:
#         img_base64 = img_base64.split(",")[1]

#     img_bytes = base64.b64decode(img_base64)

#     img_path = "static/camera_base64.jpg"
#     with open(img_path, "wb") as f:
#         f.write(img_bytes)

#     result = predict_image(img_path)

#     return jsonify({
#         "prediction": result,
#         "image_url": img_path
#     })


# =========================================
# CHAT HERBAL
# =========================================
@app.route("/chat-herbal", methods=["POST"])
def chat_herbal():
    data = request.json
    user_message = data.get("message")
    detected_spice = data.get("detected_spice")

    if not user_message:
        return jsonify({"error": "No message received"}), 400

    reply = herbal_chat(user_message, detected_spice)
    return jsonify({"reply": reply})


# =========================================
# RUN SERVER
# =========================================
if __name__ == "__main__":
    os.makedirs("static", exist_ok=True)
    app.run(host="0.0.0.0", port=5000, debug=True)