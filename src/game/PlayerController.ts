import { AudioEngine } from './AudioEngine';
import { BlockRegistry } from './BlockRegistry';
import { ChunkManager } from './ChunkManager';
import { BlockId } from './types';
import { CHUNK_HEIGHT } from './WorldGenerator';

export const PLAYER_WIDTH = 0.6;
export const PLAYER_HALF_WIDTH = PLAYER_WIDTH / 2;
export const PLAYER_HEIGHT = 1.8;
export const PLAYER_EYE_HEIGHT = 1.62;

export class PlayerController {
  public x = 0.5;
  public y = 32;
  public z = 0.5;
  public vx = 0;
  public vy = 0;
  public vz = 0;

  public yaw = 0;
  public pitch = 0;

  public onGround = false;
  public inWater = false;
  public isUnderwater = false;
  public isSprinting = false;

  public health = 20;
  public hunger = 20;
  public xpLevel = 0;
  public xpProgress = 0;

  public walkPhase = 0;
  public walkSpeedNorm = 0;
  public hurtFlash = 0;

  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private fallStartY = 0;
  private wasFalling = false;
  private stepAccum = 0;
  private hungerExhaustion = 0;
  private regenTimer = 0;
  private starveTimer = 0;

  public resetAt(x: number, y: number, z: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.onGround = false;
    this.inWater = false;
    this.isUnderwater = false;
    this.health = 20;
    this.hunger = 20;
    this.fallStartY = y;
    this.wasFalling = false;
    this.hurtFlash = 0;
  }

  public queueJump(): void {
    this.jumpBufferTimer = 0.12;
  }

  public getAabbBounds(): { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } {
    return {
      minX: this.x - PLAYER_HALF_WIDTH,
      maxX: this.x + PLAYER_HALF_WIDTH,
      minY: this.y,
      maxY: this.y + PLAYER_HEIGHT,
      minZ: this.z - PLAYER_HALF_WIDTH,
      maxZ: this.z + PLAYER_HALF_WIDTH,
    };
  }

  private collidesAt(chunks: ChunkManager, px: number, py: number, pz: number): boolean {
    const eps = 0.001;
    const minX = Math.floor(px - PLAYER_HALF_WIDTH + eps);
    const maxX = Math.floor(px + PLAYER_HALF_WIDTH - eps);
    const minY = Math.floor(py + eps);
    const maxY = Math.floor(py + PLAYER_HEIGHT - eps);
    const minZ = Math.floor(pz - PLAYER_HALF_WIDTH + eps);
    const maxZ = Math.floor(pz + PLAYER_HALF_WIDTH - eps);

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (BlockRegistry.isSolid(chunks.getBlock(x, y, z))) {
            return true;
          }
        }
      }
    }
    return false;
  }

  public update(
    dt: number,
    chunks: ChunkManager,
    audio: AudioEngine,
    input: { forward: number; strafe: number; jumpHeld: boolean; sprintHeld: boolean }
  ): void {
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 3.5);

    // Check water immersion at feet and eyes
    const feetBlock = chunks.getBlock(Math.floor(this.x), Math.floor(this.y + 0.15), Math.floor(this.z));
    const eyeBlock = chunks.getBlock(Math.floor(this.x), Math.floor(this.y + PLAYER_EYE_HEIGHT), Math.floor(this.z));
    const wasInWater = this.inWater;
    this.inWater = BlockRegistry.isLiquid(feetBlock) || BlockRegistry.isLiquid(eyeBlock);
    this.isUnderwater = BlockRegistry.isLiquid(eyeBlock);

    if (this.inWater && !wasInWater && this.vy < -3) {
      audio.playStep('water');
    }

    // Movement vector in XZ from yaw
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    // Forward direction in Three.js camera (yaw=0 looks along -Z)
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    let moveX = fwdX * input.forward + rightX * input.strafe;
    let moveZ = fwdZ * input.forward + rightZ * input.strafe;
    const moveLen = Math.hypot(moveX, moveZ);
    if (moveLen > 0.001) {
      moveX /= moveLen;
      moveZ /= moveLen;
    }

    const canSprint = this.hunger > 6 && !this.inWater;
    this.isSprinting = input.sprintHeld && input.forward > 0 && canSprint && moveLen > 0.1;

    const targetSpeed = this.inWater
      ? 3.1
      : this.isSprinting
      ? 6.6
      : 4.5;

    const accel = this.onGround ? 38 : this.inWater ? 16 : 12;
    const targetVx = moveX * targetSpeed;
    const targetVz = moveZ * targetSpeed;

    const blend = 1 - Math.exp(-accel * dt);
    this.vx += (targetVx - this.vx) * blend;
    this.vz += (targetVz - this.vz) * blend;

    // Coyote time & jump buffer
    if (this.onGround) {
      this.coyoteTimer = 0.1;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    if (this.inWater) {
      this.wasFalling = false;
      if (input.jumpHeld) {
        this.vy += 17 * dt;
        this.vy = Math.min(this.vy, 4.4);
      } else {
        this.vy -= 7.5 * dt;
        this.vy = Math.max(this.vy, -3.2);
      }
      this.vy *= Math.exp(-2.8 * dt);
    } else {
      // Gravity
      this.vy -= 26.5 * dt;
      this.vy = Math.max(this.vy, -38);

      if ((this.jumpBufferTimer > 0 || (input.jumpHeld && this.onGround)) && this.coyoteTimer > 0) {
        this.vy = 8.95;
        this.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.hungerExhaustion += 0.08;
      }
    }

    // Track falling for fall damage
    if (!this.onGround && !this.inWater && this.vy < 0) {
      if (!this.wasFalling) {
        this.wasFalling = true;
        this.fallStartY = this.y;
      } else {
        this.fallStartY = Math.max(this.fallStartY, this.y);
      }
    }

    // Axis-separated collision resolution
    const prevX = this.x;
    const prevZ = this.z;

    this.x += this.vx * dt;
    if (this.collidesAt(chunks, this.x, this.y, this.z)) {
      this.x = prevX;
      this.vx = 0;
    }

    this.z += this.vz * dt;
    if (this.collidesAt(chunks, this.x, this.y, this.z)) {
      this.z = prevZ;
      this.vz = 0;
    }

    const prevY = this.y;
    this.y += this.vy * dt;
    if (this.collidesAt(chunks, this.x, this.y, this.z)) {
      if (this.vy < 0) {
        // Landed on ground
        this.y = Math.floor(prevY + 0.001);
        // Adjust up if still overlapping due to steep step
        while (this.collidesAt(chunks, this.x, this.y, this.z) && this.y < CHUNK_HEIGHT) {
          this.y += 0.05;
        }
        if (this.wasFalling && !this.inWater) {
          const fallDist = this.fallStartY - this.y;
          if (fallDist > 3.6) {
            const dmg = Math.floor(fallDist - 3.0);
            this.takeDamage(dmg, audio);
          }
        }
        this.wasFalling = false;
        this.onGround = true;
      } else {
        // Bonked head on ceiling
        this.y = prevY;
      }
      this.vy = 0;
    } else {
      this.onGround = false;
    }

    // Prevent falling below bedrock void
    if (this.y < 1.0) {
      this.y = 2.0;
      this.vy = 0;
      this.onGround = true;
    }

    // Walking bob & footsteps
    const horizSpeed = Math.hypot(this.x - prevX, this.z - prevZ) / Math.max(dt, 0.0001);
    this.walkSpeedNorm = Math.min(1.4, horizSpeed / 4.5);
    if ((this.onGround || this.inWater) && horizSpeed > 0.35) {
      this.walkPhase += dt * horizSpeed * 2.15;
      this.stepAccum += horizSpeed * dt;
      if (this.stepAccum >= 1.85) {
        this.stepAccum = 0;
        const groundBlock = chunks.getBlock(Math.floor(this.x), Math.floor(this.y - 0.2), Math.floor(this.z));
        if (this.inWater) {
          audio.playStep('water');
        } else if (groundBlock !== BlockId.AIR) {
          audio.playStep(BlockRegistry.get(groundBlock).soundMaterial);
        }
      }
    }

    // Survival hunger & natural regeneration loop
    if (horizSpeed > 0.4) {
      this.hungerExhaustion += dt * (this.isSprinting ? 0.16 : 0.035);
    } else {
      this.hungerExhaustion += dt * 0.006;
    }

    if (this.hungerExhaustion >= 4.0) {
      this.hungerExhaustion -= 4.0;
      this.hunger = Math.max(0, this.hunger - 1);
    }

    if (this.hunger >= 18 && this.health < 20) {
      this.regenTimer += dt;
      if (this.regenTimer >= 3.0) {
        this.regenTimer = 0;
        this.health = Math.min(20, this.health + 1);
        this.hungerExhaustion += 1.2;
      }
    } else {
      this.regenTimer = 0;
    }

    if (this.hunger === 0 && this.health > 1) {
      this.starveTimer += dt;
      if (this.starveTimer >= 4.0) {
        this.starveTimer = 0;
        this.takeDamage(1, audio);
      }
    } else {
      this.starveTimer = 0;
    }
  }

  public takeDamage(amount: number, audio: AudioEngine): void {
    if (amount <= 0 || this.health <= 0) return;
    this.health = Math.max(0, this.health - amount);
    this.hurtFlash = 1.0;
    audio.playHurt();
  }

  public eatFood(restore: number, audio: AudioEngine): boolean {
    if (this.hunger >= 20) return false;
    this.hunger = Math.min(20, this.hunger + restore);
    audio.playEat();
    return true;
  }
}
