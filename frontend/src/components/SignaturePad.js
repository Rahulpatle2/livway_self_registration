import React, { useRef } from 'react'
import { View, Text, Pressable, StyleSheet } from 'react-native'
import SignatureScreen from 'react-native-signature-canvas'

/*
  Signature canvas (ANDROID / iOS). Web ke liye SignaturePad.web.js alag file hai, Metro khud sahi file chunta hai.
  Install: npx expo install react-native-signature-canvas react-native-webview
  ⚠️ Ye native version maine chalaya nahi hai, device par ek baar test karna.
*/
const TEAL = '#00A4A4'
const DANGER = '#A11D1D'

export default function SignaturePad({ value, onChange, onDrawing, height = 160, invalid = false, clearLabel = 'Clear' }) {
  const ref = useRef(null)

  return (
    <View>
      <View style={[styles.box, { height }, invalid && styles.boxInvalid]}>
        <SignatureScreen
          ref={ref}
          onBegin={() => onDrawing?.(true)}
          onEnd={() => {
            onDrawing?.(false)
            ref.current?.readSignature() // image onOK mein aati hai
          }}
          onOK={(img) => onChange?.(img)} // 'data:image/png;base64,...'
          onEmpty={() => onChange?.('')}
          autoClear={false}
          backgroundColor="#ffffff"
          penColor="#001532"
          webStyle={`.m-signature-pad--footer {display: none;} .m-signature-pad {box-shadow: none; border: none;} body,html {height: 100%;}`}
        />
      </View>
      <Pressable
        onPress={() => {
          ref.current?.clearSignature()
          onChange?.('')
        }}
        style={styles.clearBtn}
      >
        <Text style={styles.clearText}>✕ {clearLabel}</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: '#73737340', borderRadius: 8, backgroundColor: '#ffffff', overflow: 'hidden' },
  boxInvalid: { borderColor: DANGER, borderWidth: 1.5 },
  clearBtn: { alignSelf: 'flex-end', paddingVertical: 8, paddingHorizontal: 4 },
  clearText: { color: TEAL, fontSize: 14, fontWeight: '700' },
})