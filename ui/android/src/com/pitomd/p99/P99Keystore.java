package com.pitomd.p99;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;

import java.nio.ByteBuffer;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

public final class P99Keystore {
    private static final String STORE = "AndroidKeyStore";
    private static final String ALIAS = "p99.keychain";
    private static final String CIPHER = "AES/GCM/NoPadding";
    private static final int TAG_BITS = 128;

    private P99Keystore() {
    }

    private static synchronized SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        KeyStore.Entry entry = store.getEntry(ALIAS, null);
        if (entry instanceof KeyStore.SecretKeyEntry) {
            return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
        }
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        maker.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return maker.generateKey();
    }

    public static byte[] seal(byte[] plain) throws Exception {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] nonce = cipher.getIV();
        byte[] body = cipher.doFinal(plain);
        return ByteBuffer.allocate(1 + nonce.length + body.length)
                .put((byte) nonce.length)
                .put(nonce)
                .put(body)
                .array();
    }

    public static byte[] open(byte[] sealed) throws Exception {
        if (sealed.length < 1) {
            throw new IllegalArgumentException("nothing sealed");
        }
        int nonce = sealed[0] & 0xff;
        if (sealed.length < 1 + nonce) {
            throw new IllegalArgumentException("the sealed bytes are cut short");
        }
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(TAG_BITS, sealed, 1, nonce));
        return cipher.doFinal(sealed, 1 + nonce, sealed.length - 1 - nonce);
    }
}
