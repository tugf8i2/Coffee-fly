import { Platform, StyleSheet } from 'react-native';

const paper = '#FAF8F1';
const ink = '#183B2F';

export const styles = StyleSheet.create({
  loginPage: { flex: 1, backgroundColor: paper },
  loginScroller: { flex: 1 },
  loginScroll: { flexGrow: 1 },
  loginLayout: { flexGrow: 1, flexDirection: 'row', backgroundColor: paper },
  loginLayoutMobile: { flexDirection: 'column' },
  loginVisual: { width: '50%', justifyContent: 'flex-end', backgroundColor: '#254B39' },
  coverImage: { width: '100%', height: '100%' },
  loginVisualMobile: { width: '100%', height: 128 },
  caption: { paddingHorizontal: 40, paddingVertical: 24, backgroundColor: '#173D30' },
  motto: { color: paper, fontSize: 40, lineHeight: 52 },
  mottoFont: { fontFamily: 'DancingScript_600SemiBold' },
  loginPanel: { width: '50%', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 40, paddingVertical: 48 },
  loginPanelMobile: { width: '100%', flexGrow: 1, paddingHorizontal: 24, paddingVertical: 24, justifyContent: 'flex-start' },
  loginCard: { width: '100%', maxWidth: 400 },
  mobileForm: { maxWidth: 440 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logo: { width: 48, height: 36 },
  brandName: { color: ink, fontSize: 24, fontWeight: '600' },
  loginTitle: { color: ink, marginTop: 32, fontSize: 40, lineHeight: 48,
    fontFamily: Platform.select({ web: 'Georgia, serif', ios: 'Georgia', android: 'serif' }) },
  loginDescription: { color: '#526259', marginTop: 4, fontSize: 16, lineHeight: 24 },
  loginFields: { marginTop: 24, gap: 16 },
  field: { gap: 8 },
  label: { color: ink, fontSize: 15, fontWeight: '600' },
  input: { minHeight: 52, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, color: ink,
    borderWidth: 1, borderColor: '#76877D', borderRadius: 8, backgroundColor: '#FFF' },
  loginButton: { minHeight: 52, marginTop: 24, padding: 12, borderRadius: 8, backgroundColor: '#14563E',
    justifyContent: 'center', alignItems: 'center' },
  loginButtonText: { color: '#FFF', fontSize: 16, fontWeight: '600' },
  loginCopyright: { color: '#59655D', fontSize: 12, marginTop: 32 },
  loading: { backgroundColor: '#466354' },
});
