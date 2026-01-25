import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from "typeorm";

@Entity()
export class Link {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ unique: true })
    keyword!: string;

    @Column()
    @Index()
    url!: string;

    @Column({ default: 0 })
    @Index()
    hits!: number;

    @CreateDateColumn()
    createdAt!: Date;

    @UpdateDateColumn()
    updatedAt!: Date;
}
