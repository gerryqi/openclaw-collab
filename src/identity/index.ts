import { randomBytes, generateKeyPairSync, sign, verify } from 'crypto';
import { KeyPair, NodeIdentity } from '../types';

/**
 * Identity management for OpenClaw Collaboration Platform
 * Uses Node.js built-in crypto module for Ed25519 operations
 */
export class IdentityManager {
  /**
   * Generate a new Ed25519 key pair using Node.js crypto
   */
  static async generateKeyPair(): Promise<KeyPair> {
    // Use Node.js built-in crypto for Ed25519
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    
    // Export keys in DER format
    const publicKeyDer = publicKey.export({ type: 'spki', format: 'der' });
    const privateKeyDer = privateKey.export({ type: 'pkcs8', format: 'der' });
    
    return {
      publicKey: new Uint8Array(publicKeyDer),
      privateKey: new Uint8Array(privateKeyDer)
    };
  }

  /**
   * Create node identity from key pair
   */
  static createNodeIdentity(keyPair: KeyPair): NodeIdentity {
    // Extract raw public key bytes (last 32 bytes of DER)
    const publicKeyRaw = Buffer.from(keyPair.publicKey).slice(-32);
    const publicKeyBase64 = publicKeyRaw.toString('base64');
    const nodeId = `did:openclaw:ed25519:${publicKeyBase64}`;
    
    return {
      nodeId,
      publicKey: new Uint8Array(publicKeyRaw),
      privateKey: keyPair.privateKey
    };
  }

  /**
   * Generate a new node identity
   */
  static async generateNodeIdentity(): Promise<NodeIdentity> {
    const keyPair = await this.generateKeyPair();
    return this.createNodeIdentity(keyPair);
  }

  /**
   * Sign a message with private key using Node.js crypto
   */
  static async signMessage(message: Uint8Array, privateKey: Uint8Array): Promise<Uint8Array> {
    // Recreate private key from DER format
    const privateKeyObj = await import('crypto').then(crypto => 
      crypto.createPrivateKey({
        key: Buffer.from(privateKey),
        format: 'der',
        type: 'pkcs8'
      })
    );
    
    const signature = sign(null, Buffer.from(message), privateKeyObj);
    return new Uint8Array(signature);
  }

  /**
   * Verify a signature with public key using Node.js crypto
   */
  static async verifySignature(
    message: Uint8Array,
    signature: Uint8Array,
    publicKey: Uint8Array
  ): Promise<boolean> {
    // Recreate public key from DER format
    const publicKeyObj = await import('crypto').then(crypto => 
      crypto.createPublicKey({
        key: Buffer.from(publicKey),
        format: 'der',
        type: 'spki'
      })
    );
    
    return verify(null, Buffer.from(message), publicKeyObj, Buffer.from(signature));
  }

  /**
   * Sign a JSON payload
   */
  static async signJsonPayload(payload: any, privateKey: Uint8Array): Promise<string> {
    const message = new TextEncoder().encode(JSON.stringify(payload));
    const signature = await this.signMessage(message, privateKey);
    return Buffer.from(signature).toString('base64');
  }

  /**
   * Verify a signed JSON payload
   */
  static async verifyJsonPayload(
    payload: any,
    signatureBase64: string,
    publicKey: Uint8Array
  ): Promise<boolean> {
    const message = new TextEncoder().encode(JSON.stringify(payload));
    const signature = Buffer.from(signatureBase64, 'base64');
    return await this.verifySignature(message, signature, publicKey);
  }

  /**
   * Create a signed message object
   */
  static async createSignedMessage(
    payload: any,
    identity: NodeIdentity
  ): Promise<{ payload: any; signature: string; nodeId: string; timestamp: Date }> {
    if (!identity.privateKey) {
      throw new Error('Private key not available for signing');
    }

    const signature = await this.signJsonPayload(payload, identity.privateKey);
    
    return {
      payload,
      signature,
      nodeId: identity.nodeId,
      timestamp: new Date()
    };
  }

  /**
   * Verify a signed message
   */
  static async verifySignedMessage(
    signedMessage: { payload: any; signature: string; nodeId: string },
    publicKey: Uint8Array
  ): Promise<boolean> {
    return await this.verifyJsonPayload(
      signedMessage.payload,
      signedMessage.signature,
      publicKey
    );
  }

  /**
   * Extract public key from node ID
   */
  static publicKeyFromNodeId(nodeId: string): Uint8Array {
    const prefix = 'did:openclaw:ed25519:';
    if (!nodeId.startsWith(prefix)) {
      throw new Error(`Invalid node ID format: ${nodeId}`);
    }
    
    const publicKeyBase64 = nodeId.slice(prefix.length);
    const publicKeyRaw = Buffer.from(publicKeyBase64, 'base64');
    
    // Convert raw key to DER format (add Ed25519 public key prefix)
    const publicKeyDer = Buffer.concat([
      Buffer.from('302a300506032b6570032100', 'hex'),
      publicKeyRaw
    ]);
    
    return new Uint8Array(publicKeyDer);
  }

  /**
   * Generate node ID from public key
   */
  static nodeIdFromPublicKey(publicKey: Uint8Array): string {
    // Extract raw public key (last 32 bytes of DER)
    const publicKeyRaw = Buffer.from(publicKey).slice(-32);
    const publicKeyBase64 = publicKeyRaw.toString('base64');
    return `did:openclaw:ed25519:${publicKeyBase64}`;
  }

  /**
   * Generate a random task ID
   */
  static generateTaskId(): string {
    return `task_${Buffer.from(randomBytes(16)).toString('hex')}`;
  }

  /**
   * Generate a random session ID
   */
  static generateSessionId(): string {
    return `session_${Buffer.from(randomBytes(8)).toString('hex')}`;
  }
}

export default IdentityManager;
