const express = require("express");
const app = express();
app.get("/", (req, res) => res.send("Music Bot is alive!"));
app.listen(process.env.PORT || 3000);

// Discord imports
const { 
    Client, GatewayIntentBits, SlashCommandBuilder,
    REST, Routes, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder
} = require("discord.js");

const { 
    joinVoiceChannel, createAudioPlayer, createAudioResource, AudioPlayerStatus 
} = require("@discordjs/voice");

const ytSearch = require("yt-search");
const play = require("play-dl");

// ENV
const TOKEN = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

// Client
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildVoiceStates
    ]
});

// Music queue
let queue = [];
let player = createAudioPlayer();
let connection = null;

// Slash commands
const commands = [
    new SlashCommandBuilder()
        .setName("play")
        .setDescription("נגן שיר")
        .addStringOption(option =>
            option.setName("query")
                .setDescription("שם שיר או לינק")
                .setRequired(true)
        ),
    new SlashCommandBuilder().setName("queue").setDescription("הראה תור שירים"),
].map(cmd => cmd.toJSON());

// Register commands
const rest = new REST({ version: "10" }).setToken(TOKEN);
rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });

// Play next song
async function playNext(interaction) {
    if (queue.length === 0) {
        player.stop();
        return;
    }

    const nextSong = queue.shift();
    const stream = await play.stream(nextSong.url);
    const resource = createAudioResource(stream.stream, { inputType: stream.type });
    player.play(resource);

    if (connection) connection.subscribe(player);

    if (interaction) {
        const embed = new EmbedBuilder()
            .setTitle("🎶 מנגן עכשיו")
            .setDescription(`**${nextSong.title}**`)
            .setThumbnail(nextSong.thumbnail)
            .setColor("#00ff88");

        const buttons = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId("pause").setLabel("⏸ Pause").setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId("resume").setLabel("▶ Resume").setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId("skip").setLabel("⏭ Skip").setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId("stop").setLabel("🛑 Stop").setStyle(ButtonStyle.Danger)
        );

        await interaction.editReply({ embeds: [embed], components: [buttons] });
    }
}

// MAIN INTERACTION
client.on("interactionCreate", async interaction => {
    if (interaction.isChatInputCommand()) {
        const command = interaction.commandName;

        if (command === "play") {
            const query = interaction.options.getString("query");
            const voiceChannel = interaction.member.voice.channel;

            if (!voiceChannel)
                return interaction.reply({ content: "❌ אתה חייב להיות בחדר קול!", ephemeral: true });

            await interaction.deferReply();

            // Connect
            connection = joinVoiceChannel({
                channelId: voiceChannel.id,
                guildId: interaction.guild.id,
                adapterCreator: interaction.guild.voiceAdapterCreator
            });

            // SPOTIFY FIX
            let searchQuery = query;
            if (query.includes("spotify")) {
                const spotifyTrack = await play.spotify(query);
                searchQuery = `${spotifyTrack.name} ${spotifyTrack.artists[0].name}`;
            }

            // Search YT
            const result = await ytSearch(searchQuery);
            if (!result.videos.length)
                return interaction.editReply("❌ לא נמצא שיר.");

            const song = {
                title: result.videos[0].title,
                url: result.videos[0].url,
                thumbnail: result.videos[0].thumbnail
            };

            queue.push(song);

            if (player.state.status !== AudioPlayerStatus.Playing) {
                playNext(interaction);
            } else {
                interaction.editReply(`🎵 נוסף לתור: **${song.title}**`);
            }
        }

        if (command === "queue") {
            if (queue.length === 0) return interaction.reply("📭 התור ריק.");

            const list = queue.map((s, i) => `${i + 1}. ${s.title}`).join("\n");
            interaction.reply("🎶 **תור שירים:**\n" + list);
        }
    }

    // BUTTON HANDLERS
    if (interaction.isButton()) {
        const id = interaction.customId;

        if (id === "pause") {
            player.pause();
            return interaction.reply("⏸️ נעצר.");
        }

        if (id === "resume") {
            player.unpause();
            return interaction.reply("▶️ המשיך.");
        }

        if (id === "skip") {
            player.stop();
            playNext(interaction);
            return interaction.reply("⏭️ דילגת.");
        }

        if (id === "stop") {
            queue = [];
            player.stop();
            return interaction.reply("🛑 נעצר.");
        }
    }
});

client.login(TOKEN);
